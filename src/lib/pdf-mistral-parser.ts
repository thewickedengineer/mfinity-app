import { Mistral } from "@mistralai/mistralai";
import { v4 as uuidv4 } from "uuid";
import { categorizeTransaction } from "./parser";
import type { Transaction, InvestmentHolding, AccountType } from "./types";

function getMistralClient() {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) throw new Error("MISTRAL_API_KEY is not set in .env.local");
  return new Mistral({ apiKey });
}

// ── Step 1: OCR → raw markdown ─────────────────────────────────────────────

export async function extractMarkdownFromPDF(pdfBuffer: Buffer): Promise<string> {
  const client = getMistralClient();
  const base64Pdf = pdfBuffer.toString("base64");

  const ocrResponse = await client.ocr.process({
    document: {
      type: "document_url",
      documentUrl: "data:application/pdf;base64," + base64Pdf,
    },
    model: "mistral-ocr-latest",
    includeImageBase64: false,
  });

  // Combine all pages into one markdown string
  const pages = (ocrResponse as { pages?: { markdown?: string }[] }).pages ?? [];
  return pages.map((p) => p.markdown ?? "").join("\n\n---PAGE---\n\n");
}

// ── Step 2: Markdown → structured JSON via Mistral chat ───────────────────

const VALID_CATEGORIES = `investment, food_dining, shopping, health, cafe, activities, insurance, education, money_transfer, bills_utilities, transport, entertainment, groceries, rent_mortgage, salary, interest, dividend, refund, other`;

const TRANSACTION_SCHEMA = `{
  "accountSummary": {
    "accountHolder": "string or null",
    "accountNumber": "last 4 digits or null",
    "statementPeriod": "e.g. Jan 2026 - Mar 2026 or null",
    "statementEndDate": "YYYY-MM-DD of the last day of the statement period, or null",
    "previousBalance": number or null,
    "closingBalance": number or null
  },
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "description": "transaction description",
      "amount": number with exactly 2 decimal places, always positive (e.g. 1234.56),
      "type": "credit" or "debit",
      "category": "one of: ${VALID_CATEGORIES}"
    }
  ]
}`;

const INVESTMENT_SCHEMA = `{
  "accountSummary": {
    "accountHolder": "string or null",
    "totalValue": number or null,
    "statementDate": "YYYY-MM-DD or null"
  },
  "holdings": [
    {
      "symbol": "ticker or short code",
      "name": "full security name",
      "quantity": number,
      "avgCost": number or 0,
      "currentPrice": number or 0,
      "marketValue": number
    }
  ]
}`;

async function parseMarkdownWithMistral(
  markdown: string,
  isInvestment: boolean
): Promise<Record<string, unknown>> {
  const client = getMistralClient();

  const schema = isInvestment ? INVESTMENT_SCHEMA : TRANSACTION_SCHEMA;
  const rules = isInvestment
    ? `- Extract every holding/position
- All numbers must be positive and numeric (no currency symbols or commas)
- Use 0 for unavailable numeric fields
- Return ONLY valid JSON, no markdown fences`
    : `- Extract EVERY actual transaction (don't skip any)
- CRITICAL — accountSummary.closingBalance: scan the ENTIRE document for the account's final balance at the end of the statement period. Look for ANY of these exact labels: "Account Closing Balance", "Closing Balance", "Ending Balance", "Balance at End of Period", "New Balance". Extract that dollar amount as a positive number with 2 decimal places. This is MANDATORY — do not return null if any such label appears anywhere in the document.
- CRITICAL — accountSummary.previousBalance: for credit card statements, scan the document for the carry-over balance from the prior billing cycle. Look for ANY of these labels: "Previous Balance", "Previous Statement Balance", "Previous Month Balance", "Last Statement Balance", "Balance from Previous Statement", "Opening Balance". Extract that dollar amount as a positive number with 2 decimal places. This is MANDATORY for credit card statements — do not return null if any such label appears.
- accountSummary.statementEndDate: the last date of the statement period in YYYY-MM-DD format.
- The transactions[] array contains ONLY actual money movements (purchases, payments, deposits, withdrawals, fees, interest charges). NEVER add balance summary rows to transactions[].
- The following lines are NEVER transactions — capture their values in accountSummary fields but do NOT add them to transactions[]:
  "Previous Balance", "Previous Statement Balance", "Balance Forward", "Balance Brought Forward",
  "Carried Forward", "Opening Balance", "Account Opening Balance",
  "Closing Balance", "Account Closing Balance", "Ending Balance", "New Balance", "Balance at End of Period"
- Dates in YYYY-MM-DD format
- CRITICAL — you MUST preserve decimal points in every monetary amount. This is the single most important rule for amounts:
  - Canadian bank statements use period (.) as the decimal separator and comma (,) as the thousands separator
  - OCR text often drops or obscures the decimal point — you must identify and restore it from context
  - Every amount MUST be output with exactly 2 decimal places: e.g. 1234.56, 5.00, 120.00
  - If the OCR text shows "1,234 56", "1234 56", "123456", or "1,23456" where the statement clearly shows "$1,234.56", you MUST output 1234.56 — never 123456
  - Look at the surrounding amounts in the statement to determine the correct magnitude; a transaction for groceries will never be $5000.00 when it should be $50.00
  - NEVER output an amount as a bare integer with no decimal point — if you are unsure of the cents, append ".00"
- Always output amount as a positive number (no symbols, no commas, no minus sign)
- Determine direction using type, not sign:
  - type = "credit" for money IN to the account (deposits, refunds, payments received, salary, interest earned, cashback)
  - type = "debit" for money OUT of the account (purchases, withdrawals, fees, charges)
- For credit cards specifically:
  - A purchase or charge → type = "debit"
  - A payment made to the card, a refund, or a credit → type = "credit"
  - If the raw statement shows a MINUS sign or CR indicator on an amount, that line is a credit (money returned or paid into the card account) — set type = "credit"
  - CRITICAL — payment transactions MUST be included: lines such as "PAYMENT - THANK YOU", "PAYMENT THANK YOU", "INTERNET BANKING PAYMENT", "ONLINE PAYMENT", "CREDIT CARD PAYMENT", "PAYMENT RECEIVED", "AUTOMATED PAYMENT", or any line containing the word "PAYMENT" with an associated dollar amount are real transactions that MUST appear in transactions[] with type = "credit". Do NOT skip or omit them.
- category: choose the BEST match from: ${VALID_CATEGORIES}
  - salary: payroll, direct deposit, employment income
  - food_dining: restaurants, fast food, takeout apps
  - shopping: retail, e-commerce (Amazon, etc.)
  - health: pharmacy, hospital, clinic, doctor
  - cafe: coffee shops, bakeries, tea
  - activities: gym, sports, recreation
  - education: school, courses, books, subscriptions like Udemy
  - money_transfer: e-transfer, Interac, wire transfer, UPI, peer-to-peer
  - bills_utilities: electricity, water, internet, phone, gas
  - transport: Uber, taxi, fuel, transit, parking
  - entertainment: Netflix, Spotify, cinema, gaming
  - groceries: supermarket, grocery stores
  - rent_mortgage: rent payments, mortgage
  - interest: interest earned or charged
  - dividend: dividend payments
  - investment: brokerage, SIP, mutual funds
  - refund: refunds, cashback, chargebacks
  - other: anything that doesn't clearly match
- Return ONLY valid JSON, no markdown fences`;

  const prompt = `You are a financial data extractor. The text below is a bank statement extracted via OCR in markdown format.

Extract all data and return a JSON object matching this exact schema:
${schema}

Rules:
${rules}

Bank statement markdown:
${markdown}`;

  const response = await client.chat.complete({
    model: "mistral-small-latest",
    messages: [{ role: "user", content: prompt }],
    responseFormat: { type: "json_object" },
  });

  const text =
    response.choices?.[0]?.message?.content ?? "{}";

  const raw = typeof text === "string" ? text : JSON.stringify(text);
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  return JSON.parse(cleaned) as Record<string, unknown>;
}

// ── Public result type ──────────────────────────────────────────────────────

export interface MistralParseResult {
  rawMarkdown: string;
  transactions: Transaction[];
  holdings: InvestmentHolding[];
  accountSummary: {
    accountHolder?: string;
    accountNumber?: string;
    statementPeriod?: string;
    statementEndDate?: string;
    previousBalance?: number;
    closingBalance?: number;
    totalValue?: number;
    statementDate?: string;
  };
}

// ── Regex fallback: extract closing balance directly from OCR markdown ────────

function extractClosingBalanceFromMarkdown(markdown: string): number | undefined {
  // Try each label in priority order; value may be on same line or next non-empty line
  const labels = [
    "account closing balance",
    "closing balance",
    "ending balance",
    "balance at end of period",
    "new balance",
  ];

  const lines = markdown.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const lower = lines[i].toLowerCase();
    if (!labels.some((lbl) => lower.includes(lbl))) continue;

    // Look for a dollar amount on this line or the next two lines
    for (let j = i; j <= Math.min(i + 2, lines.length - 1); j++) {
      const match = lines[j].match(/\$?\s*([\d,]+\.\d{2})/);
      if (match) {
        const value = parseFloat(match[1].replace(/,/g, ""));
        if (value > 0) return value;
      }
    }
  }
  return undefined;
}

// ── Main entry point ────────────────────────────────────────────────────────

export async function parsePDFWithMistral(
  pdfBuffer: Buffer,
  accountType: AccountType,
  accountName: string,
  uploadId: string
): Promise<MistralParseResult> {
  const isInvestment = accountType === "investment";
  const accountId = accountName.toLowerCase().replace(/\s+/g, "-");

  // Step 1: OCR
  const rawMarkdown = await extractMarkdownFromPDF(pdfBuffer);

  // Step 2: Chat parse
  const parsed = await parseMarkdownWithMistral(rawMarkdown, isInvestment);

  const summary = (parsed.accountSummary ?? {}) as Record<string, unknown>;

  // Use Mistral's extracted closing balance if it's a valid positive number;
  // fall back to regex scan of raw OCR text so it's never missed.
  const aiClosingBalance = typeof summary.closingBalance === "number" && summary.closingBalance > 0
    ? summary.closingBalance
    : undefined;
  const closingBalance = aiClosingBalance ?? extractClosingBalanceFromMarkdown(rawMarkdown);

  const result: MistralParseResult = {
    rawMarkdown,
    transactions: [],
    holdings: [],
    accountSummary: {
      accountHolder:    summary.accountHolder    as string | undefined,
      accountNumber:    summary.accountNumber    as string | undefined,
      statementPeriod:  summary.statementPeriod  as string | undefined,
      statementEndDate: summary.statementEndDate as string | undefined,
      previousBalance:  typeof summary.previousBalance === "number" && summary.previousBalance !== 0
        ? Math.abs(summary.previousBalance) : undefined,
      closingBalance,
      totalValue:       summary.totalValue       as number | undefined,
      statementDate:    summary.statementDate    as string | undefined,
    },
  };

  if (isInvestment) {
    const holdingsRaw = (parsed.holdings ?? []) as Record<string, unknown>[];
    result.holdings = holdingsRaw.map((h) => ({
      id: uuidv4(),
      symbol: String(h.symbol ?? "N/A"),
      name: String(h.name ?? h.symbol ?? "Unknown"),
      quantity: Number(h.quantity) || 0,
      avgCost: Number(h.avgCost) || 0,
      currentPrice: Number(h.currentPrice) || 0,
      marketValue: Number(h.marketValue) || 0,
      gainLoss:
        (Number(h.marketValue) || 0) -
        (Number(h.quantity) || 0) * (Number(h.avgCost) || 0),
      accountId,
    }));
  } else {
    const validCategories = new Set(VALID_CATEGORIES.split(", "));
    const txRaw = (parsed.transactions ?? []) as Record<string, unknown>[];
    result.transactions = txRaw
      .filter((t) => Number(t.amount) > 0)
      .map((t) => {
        const aiCategory = String(t.category ?? "").trim();
        const category = validCategories.has(aiCategory)
          ? (aiCategory as import("./types").TransactionCategory)
          : categorizeTransaction(String(t.description ?? ""));
        return {
          id: uuidv4(),
          date: String(t.date ?? new Date().toISOString().split("T")[0]),
          description: String(t.description ?? "").trim(),
          amount: Math.abs(Number(t.amount)),
          type: t.type === "credit" ? "credit" : "debit",
          category,
          accountType,
          accountName,
          uploadId,
        };
      });
  }

  return result;
}
