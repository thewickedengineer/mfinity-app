import { v4 as uuidv4 } from "uuid";
import * as XLSX from "xlsx";
import AdmZip from "adm-zip";
import { parseExcelTransactions, parseInvestmentData } from "./parser";
import { parsePDFWithMistral } from "./pdf-mistral-parser";
import { isStatementAgentConfigured } from "./statement-agent";
import { categorizeTransactionsWithMistral } from "./categorizer";
import { MAX_FILE_BYTES } from "./statement-files";
import type { AccountType, DocumentResult } from "./types";

const SUPPORTED = [".pdf", ".csv", ".xls", ".xlsx"];
const MAX_ZIP_ENTRIES = 50;
const MAX_ZIP_BYTES = 100 * 1024 * 1024;

export interface StatementFile {
  filename: string;
  content: Buffer;
}

/** A file the user can fix by choosing a different one. */
export class UnsupportedFile extends Error {}

const isSupported = (name: string) => SUPPORTED.some((ext) => name.toLowerCase().endsWith(ext));

function check(file: StatementFile): StatementFile {
  if (!isSupported(file.filename)) throw new UnsupportedFile(`${file.filename}: use PDF, CSV, XLS, XLSX or ZIP`);
  if (file.content.length === 0) throw new UnsupportedFile(`${file.filename} is empty`);
  if (file.content.length > MAX_FILE_BYTES) throw new UnsupportedFile(`${file.filename} is over 20 MB`);
  if (file.filename.toLowerCase().endsWith(".pdf") && file.content.subarray(0, 4).toString() !== "%PDF") {
    throw new UnsupportedFile(`${file.filename} is not a valid PDF`);
  }
  return file;
}

/** One upload becomes one document, or one per statement inside a ZIP. */
export function expandUpload(filename: string, content: Buffer): StatementFile[] {
  if (!filename.toLowerCase().endsWith(".zip")) return [check({ filename, content })];

  let zip: AdmZip;
  try {
    zip = new AdmZip(content);
  } catch {
    throw new UnsupportedFile(`${filename} is not a valid ZIP`);
  }
  const entries = zip.getEntries().filter(
    // macOS zips carry a "__MACOSX/._name.pdf" shadow of every file.
    (e) => !e.isDirectory && isSupported(e.name) && !e.name.startsWith("._") && !e.entryName.startsWith("__MACOSX/")
  );
  if (entries.length === 0) throw new UnsupportedFile(`${filename} contains no PDF, CSV or Excel files`);
  if (entries.length > MAX_ZIP_ENTRIES) throw new UnsupportedFile(`${filename} holds more than ${MAX_ZIP_ENTRIES} statements`);
  if (entries.reduce((sum, e) => sum + e.header.size, 0) > MAX_ZIP_BYTES) {
    throw new UnsupportedFile(`${filename} unpacks to more than 100 MB`);
  }
  return entries.map((e) => check({ filename: e.name, content: e.getData() }));
}

/** Reads one statement. Touches nothing in the database. */
export async function parseStatement(
  file: StatementFile,
  accountType: AccountType,
  accountName: string
): Promise<DocumentResult> {
  const { filename, content } = file;
  const isInvestment = accountType === "investment";
  const uploadId = uuidv4();

  if (filename.toLowerCase().endsWith(".pdf")) {
    // The agent brings its own model; only the in-process path needs Mistral.
    if (!isStatementAgentConfigured() && !process.env.MISTRAL_API_KEY) {
      throw new Error("MISTRAL_API_KEY is not configured (required to structure PDF statements)");
    }
    const { transactions, holdings, accountSummary: s } =
      await parsePDFWithMistral(content, accountType, accountName, uploadId);
    return {
      transactions,
      holdings,
      facts: {
        previousBalance: s.previousBalance,
        closingBalance: s.closingBalance,
        statementEndDate: s.statementEndDate,
        institution: s.bankName,
        cardName: s.cardName,
        mask: s.accountNumber,
        creditLimit: s.creditLimit,
        statementCloseDate: s.statementCloseDate,
        paymentDue: s.paymentDue,
        paymentDueDate: s.paymentDueDate,
        minimumPayment: s.minimumPayment,
        interestRate: s.interestRate,
        totalValue: s.totalValue ?? undefined,
        statementDate: s.statementDate ?? undefined,
      },
    };
  }

  const workbook = XLSX.read(content, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet) as Record<string, string | number | undefined>[];

  // A spreadsheet export carries rows and nothing else — no statement header.
  if (isInvestment) {
    const accountId = accountName.toLowerCase().replace(/\s+/g, "-");
    return { transactions: [], holdings: parseInvestmentData(rows, accountId), facts: {} };
  }
  const parsed = parseExcelTransactions(rows, accountType, accountName, uploadId);
  return { transactions: await categorizeTransactionsWithMistral(parsed), holdings: [], facts: {} };
}
