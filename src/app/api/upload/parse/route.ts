import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import * as XLSX from "xlsx";
import AdmZip from "adm-zip";
import { parseExcelTransactions } from "@/lib/parser";
import { parsePDFWithMistral } from "@/lib/pdf-mistral-parser";
import { categorizeTransactionsWithMistral } from "@/lib/categorizer";
import { detectRecurringIds } from "@/lib/store";
import { auth } from "@/lib/auth";
import type { AccountType, Transaction } from "@/lib/types";

interface FileEntry {
  buffer: Buffer;
  filename: string;
}

interface ParseResult {
  transactions: Transaction[];
  previousBalance?: number;
  closingBalance?: number;
  statementEndDate?: string;
}

// Parse a single file and return transactions + account summary without touching the database.
async function parseFileOnly(
  entry: FileEntry,
  accountType: AccountType,
  accountName: string
): Promise<ParseResult> {
  const { buffer, filename } = entry;
  const tempUploadId = uuidv4();

  if (filename.endsWith(".pdf")) {
    if (!process.env.MISTRAL_API_KEY) throw new Error("MISTRAL_API_KEY is not configured");
    const result = await parsePDFWithMistral(buffer, accountType, accountName, tempUploadId);
    return {
      transactions: result.transactions,
      previousBalance: result.accountSummary.previousBalance,
      closingBalance: result.accountSummary.closingBalance,
      statementEndDate: result.accountSummary.statementEndDate,
    };
  }

  if (filename.endsWith(".xlsx") || filename.endsWith(".xls") || filename.endsWith(".csv")) {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet) as Record<string, string | number | undefined>[];
    const parsed = parseExcelTransactions(rows, accountType, accountName, tempUploadId);
    return { transactions: await categorizeTransactionsWithMistral(parsed) };
  }

  throw new Error(`Unsupported file format: ${filename}`);
}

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
  if (entries.length === 0) throw new Error(`ZIP "${originalName}" contains no supported files`);
  return entries;
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const formData = await request.formData();
    const accountType = (formData.get("accountType") as AccountType) || "chequing";
    const accountName = (formData.get("accountName") as string) || "My Account";

    const rawFiles = [
      ...(formData.getAll("files") as File[]),
      ...(formData.getAll("file") as File[]),
    ].filter(Boolean);

    if (rawFiles.length === 0) return NextResponse.json({ error: "No files provided" }, { status: 400 });

    const fileEntries: FileEntry[] = [];
    for (const file of rawFiles) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const name = file.name.toLowerCase();
      fileEntries.push(...(name.endsWith(".zip") ? extractZip(buffer, file.name) : [{ buffer, filename: name }]));
    }

    const allTransactions: Transaction[] = [];
    let previousBalance: number | undefined;
    let closingBalance: number | undefined;
    let statementEndDate: string | undefined;

    for (const entry of fileEntries) {
      const result = await parseFileOnly(entry, accountType, accountName);
      allTransactions.push(...result.transactions);
      // Keep the balance fields from the file with the latest statement end date
      if (result.statementEndDate) {
        if (!statementEndDate || result.statementEndDate > statementEndDate) {
          statementEndDate = result.statementEndDate;
          closingBalance = result.closingBalance;
          previousBalance = result.previousBalance;
        }
      } else if (result.closingBalance !== undefined && closingBalance === undefined) {
        closingBalance = result.closingBalance;
        previousBalance = result.previousBalance;
      }
    }

    // Detect recurring transactions against existing DB history
    const recurringIds = await detectRecurringIds(
      allTransactions.map((t) => ({ id: t.id, description: t.description, amount: t.amount, date: t.date })),
      session.user.id
    );

    const annotated = allTransactions.map((t) => ({
      ...t,
      isRecurring: recurringIds.has(t.id) ? true : (t.isRecurring ?? false),
    }));

    return NextResponse.json({
      transactions: annotated,
      fileCount: fileEntries.length,
      previousBalance,
      closingBalance,
      statementEndDate,
    });
  } catch (error) {
    console.error("Parse error:", error);
    const message = error instanceof Error ? error.message : "Failed to parse file";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
