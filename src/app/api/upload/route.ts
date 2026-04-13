import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import * as XLSX from "xlsx";
import AdmZip from "adm-zip";
import { parseExcelTransactions, parseInvestmentData } from "@/lib/parser";
import { parsePDFWithMistral } from "@/lib/pdf-mistral-parser";
import { categorizeTransactionsWithMistral } from "@/lib/categorizer";
import { addTransactions, upsertAccount, addHoldings, addUpload, getAccountById } from "@/lib/store";
import { auth } from "@/lib/auth";
import type { AccountType } from "@/lib/types";

interface FileEntry {
  buffer: Buffer;
  filename: string;
}

// Process a single statement file and return transaction count + period
async function processFile(
  entry: FileEntry,
  accountType: AccountType,
  accountName: string,
  userId: string,
  isAdmin: boolean
): Promise<{ inserted: number; skipped: number; periodStart: string; periodEnd: string }> {
  const { buffer, filename } = entry;
  const isInvestment = accountType === "investment";
  const uploadId = uuidv4();
  const accountId = accountName.toLowerCase().replace(/\s+/g, "-");
  let inserted = 0;
  let skipped = 0;
  let periodStart = "";
  let periodEnd = "";

  if (filename.endsWith(".pdf")) {
    if (!process.env.MISTRAL_API_KEY) throw new Error("MISTRAL_API_KEY is not configured");

    const result = await parsePDFWithMistral(buffer, accountType, accountName, uploadId);

    if (isInvestment) {
      await addHoldings(result.holdings, userId);
      const totalValue =
        result.accountSummary.totalValue ??
        result.holdings.reduce((sum, h) => sum + h.marketValue, 0);
      await upsertAccount({ id: accountId, name: accountName, type: "investment", balance: totalValue, currency: "CAD" }, userId);
      inserted = result.holdings.length;
      periodStart = result.accountSummary.statementDate ?? new Date().toISOString().split("T")[0];
      periodEnd = periodStart;
    } else {
      const transactions = result.transactions;
      if (transactions.length > 0) {
        const dates = transactions.map((t) => t.date).sort();
        periodStart = dates[0];
        periodEnd = dates[dates.length - 1];
      }
      const addResult = await addTransactions(transactions, userId);
      inserted = addResult.inserted;
      skipped = addResult.skipped;

      const txCredits = transactions.filter((t) => t.type === "credit").reduce((s, t) => s + t.amount, 0);
      const txDebits  = transactions.filter((t) => t.type === "debit").reduce((s, t) => s + t.amount, 0);
      const statedClosingBalance = typeof result.accountSummary.closingBalance === "number" && result.accountSummary.closingBalance >= 0
        ? result.accountSummary.closingBalance
        : null;
      const hasExplicitClosingBalance = accountType !== "credit_card" && statedClosingBalance !== null;

      if (hasExplicitClosingBalance || inserted > 0) {
        let balance: number;
        const balanceDate = result.accountSummary.statementEndDate ?? periodEnd ?? undefined;
        if (accountType === "credit_card") {
          // Outstanding = previous balance (from statement) + current spends − current payments
          const previousOutstanding = result.accountSummary.previousBalance ?? 0;
          balance = previousOutstanding + txDebits - txCredits;
        } else {
          balance = statedClosingBalance !== null ? statedClosingBalance : txCredits - txDebits;
        }
        await upsertAccount({ id: accountId, name: accountName, type: accountType, balance, currency: "CAD", balanceDate }, userId);
      }
    }
  } else if (filename.endsWith(".xlsx") || filename.endsWith(".xls") || filename.endsWith(".csv")) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet) as Record<string, string | number | undefined>[];

    if (isInvestment) {
      const holdings = parseInvestmentData(rows, accountId);
      await addHoldings(holdings, userId);
      const totalValue = holdings.reduce((sum, h) => sum + h.marketValue, 0);
      await upsertAccount({ id: accountId, name: accountName, type: "investment", balance: totalValue, currency: "CAD" }, userId);
      inserted = holdings.length;
      periodStart = new Date().toISOString().split("T")[0];
      periodEnd = periodStart;
    } else {
      const parsed = parseExcelTransactions(rows, accountType, accountName, uploadId);
      const transactions = await categorizeTransactionsWithMistral(parsed);
      if (transactions.length > 0) {
        const dates = transactions.map((t) => t.date).sort();
        periodStart = dates[0];
        periodEnd = dates[dates.length - 1];
      }
      const addResult = await addTransactions(transactions, userId);
      inserted = addResult.inserted;
      skipped = addResult.skipped;
      if (inserted > 0) {
        const exCredits = transactions.filter((t) => t.type === "credit").reduce((s, t) => s + t.amount, 0);
        const exDebits  = transactions.filter((t) => t.type === "debit").reduce((s, t) => s + t.amount, 0);
        let exBalance: number;
        if (accountType === "credit_card") {
          const existing = await getAccountById(accountId, userId, isAdmin);
          const previousOutstanding = existing ? Math.abs(existing.balance) : 0;
          exBalance = previousOutstanding + exDebits - exCredits;
        } else {
          exBalance = exCredits - exDebits;
        }
        const exBalanceDate = periodEnd ?? undefined;
        await upsertAccount({ id: accountId, name: accountName, type: accountType, balance: exBalance, currency: "CAD", balanceDate: exBalanceDate }, userId);
      }
    }
  } else {
    throw new Error(`Unsupported file format: ${filename}`);
  }

  await addUpload(
    { id: uploadId, filename, uploadDate: new Date().toISOString(), accountType, accountName, transactionCount: inserted, periodStart, periodEnd },
    userId
  );

  return { inserted, skipped, periodStart, periodEnd };
}

// Expand a zip buffer into individual file entries
function extractZip(buffer: Buffer, originalName: string): FileEntry[] {
  const zip = new AdmZip(buffer);
  const entries: FileEntry[] = [];
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const name = entry.name.toLowerCase();
    if (name.endsWith(".pdf") || name.endsWith(".xlsx") || name.endsWith(".xls") || name.endsWith(".csv")) {
      entries.push({ buffer: entry.getData(), filename: name });
    }
  }
  if (entries.length === 0) {
    throw new Error(`ZIP file "${originalName}" contains no supported statement files (PDF, Excel, CSV)`);
  }
  return entries;
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

    const formData = await request.formData();
    const accountType = (formData.get("accountType") as AccountType) || "chequing";
    const accountName = (formData.get("accountName") as string) || "My Account";

    // Collect all uploaded files (key "files" for multiple, "file" for single)
    const rawFiles = [
      ...(formData.getAll("files") as File[]),
      ...(formData.getAll("file") as File[]),
    ].filter(Boolean);

    if (rawFiles.length === 0) {
      return NextResponse.json({ error: "No files provided" }, { status: 400 });
    }

    // Expand ZIPs and collect all individual file entries
    const fileEntries: FileEntry[] = [];
    for (const file of rawFiles) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const name = file.name.toLowerCase();
      if (name.endsWith(".zip")) {
        fileEntries.push(...extractZip(buffer, file.name));
      } else {
        fileEntries.push({ buffer, filename: name });
      }
    }

    // Process each file
    let totalInserted = 0;
    let totalSkipped = 0;
    let overallStart = "";
    let overallEnd = "";

    for (const entry of fileEntries) {
      const result = await processFile(entry, accountType, accountName, userId, isAdmin);
      totalInserted += result.inserted;
      totalSkipped += result.skipped;
      if (!overallStart || result.periodStart < overallStart) overallStart = result.periodStart;
      if (!overallEnd || result.periodEnd > overallEnd) overallEnd = result.periodEnd;
    }

    return NextResponse.json({
      success: true,
      fileCount: fileEntries.length,
      transactionCount: totalInserted,
      skippedCount: totalSkipped,
      periodStart: overallStart,
      periodEnd: overallEnd,
    });
  } catch (error) {
    console.error("Upload error:", error);
    const message = error instanceof Error ? error.message : "Failed to process file";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
