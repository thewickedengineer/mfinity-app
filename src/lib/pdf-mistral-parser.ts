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

const VALID_CATEGORIES = `investment, food_dining, shopping, health, cafe, activities, education, money_transfer, bills_utilities, transport, entertainment, groceries, rent_mortgage, salary, interest, dividend, refund, other`;

const TRANSACTION_SCHEMA = `{
  "accountSummary": {
    "accountHolder": "string or null",
    "accountNumber": "last 4 digits or null",
    "statementPeriod": "e.g. Jan 2026 - Mar 2026 or null",
    "openingBalance": number or null,
    "closingBalance": number or null
  },
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "description": "transaction description",
      "amount": number (always positive, no symbols or commas),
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
    : `- Extract EVERY transaction (don't skip any)
- Dates in YYYY-MM-DD format
- Amounts always positive numbers (no symbols, no commas)
- type = "credit" for money IN (deposits, refunds, salary, interest earned)
- type = "debit" for money OUT (purchases, withdrawals, payments, fees)
- For credit cards: purchases = "debit", payments/refunds = "credit"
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
    openingBalance?: number;
    closingBalance?: number;
    totalValue?: number;
    statementDate?: string;
  };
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
  const result: MistralParseResult = {
    rawMarkdown,
    transactions: [],
    holdings: [],
    accountSummary: {
      accountHolder: summary.accountHolder as string | undefined,
      accountNumber: summary.accountNumber as string | undefined,
      statementPeriod: summary.statementPeriod as string | undefined,
      openingBalance: summary.openingBalance as number | undefined,
      closingBalance: summary.closingBalance as number | undefined,
      totalValue: summary.totalValue as number | undefined,
      statementDate: summary.statementDate as string | undefined,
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
