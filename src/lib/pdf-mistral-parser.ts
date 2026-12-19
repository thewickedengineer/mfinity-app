import { Mistral } from "@mistralai/mistralai";
import { v4 as uuidv4 } from "uuid";
import { categorizeTransaction } from "./parser";
import { extractMarkdown as azureExtractMarkdown, isAzureDocIntelligenceConfigured } from "./azure-doc-intelligence";
import { isStatementAgentConfigured, readStatementWithAgent } from "./statement-agent";
import type { Transaction, InvestmentHolding, AccountType } from "./types";

function getMistralClient() {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) throw new Error("MISTRAL_API_KEY is not set in .env.local");
  return new Mistral({ apiKey });
}

// ── Step 1: OCR → raw markdown ─────────────────────────────────────────────

export type OcrProvider = "mistral" | "azure";

/**
 * Which OCR provider runs the layout stage. Mistral OCR is the default: it
 * needs no second vendor and the structuring model already runs on Mistral.
 *
 * Azure Document Intelligence is better at this — `prebuilt-layout` rebuilds
 * multi-column transaction tables as HTML tables, which preserves the
 * withdrawals/deposits distinction that flowed OCR loses — but it earns that
 * only once a custom model is trained on real statements. Set
 * `PDF_OCR_PROVIDER=azure` (with `AZURE_DOC_INTELLIGENCE_MODEL` pointed at the
 * trained model) to switch the pipeline over.
 */
export function ocrProvider(): OcrProvider {
  return process.env.PDF_OCR_PROVIDER?.trim().toLowerCase() === "azure" ? "azure" : "mistral";
}

/**
 * Turns a statement PDF into markdown for the structuring step.
 *
 * Mistral OCR is never skipped as the fallback, so an Azure outage or a
 * misconfigured endpoint degrades the pipeline rather than breaking uploads.
 */
export async function extractMarkdownFromPDF(pdfBuffer: Buffer): Promise<string> {
  if (ocrProvider() === "azure") {
    if (!isAzureDocIntelligenceConfigured()) {
      console.warn("[pdf] PDF_OCR_PROVIDER=azure but AZURE_DOC_INTELLIGENCE_* is not set; using Mistral OCR");
    } else {
      try {
        const markdown = await azureExtractMarkdown(pdfBuffer);
        if (markdown.trim()) return markdown;
        console.warn("[pdf] Document Intelligence returned empty content; falling back to Mistral OCR");
      } catch (err) {
        console.error("[pdf] Document Intelligence failed, falling back to Mistral OCR:", err);
      }
    }
  }

  return extractMarkdownWithMistral(pdfBuffer);
}

async function extractMarkdownWithMistral(pdfBuffer: Buffer): Promise<string> {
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
    "bankName": "issuing bank or brokerage, e.g. Scotiabank / TD / American Express, or null",
    "cardName": "credit cards only: the card's product name, e.g. Passport Visa Infinite / Cobalt / Cash Back Mastercard, or null",
    "statementPeriod": "e.g. Jan 2026 - Mar 2026 or null",
    "statementStartDate": "YYYY-MM-DD of the first day of the statement period, or null",
    "statementEndDate": "YYYY-MM-DD of the last day of the statement period, or null",
    "previousBalance": number or null,
    "closingBalance": number or null,
    "creditLimit": number or null,
    "paymentDue": number or null,
    "minimumPayment": number or null,
    "paymentDueDate": "YYYY-MM-DD or null",
    "statementCloseDate": "YYYY-MM-DD or null",
    "interestRate": number or null
  },
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "description": "transaction description",
      "amount": number with exactly 2 decimal places, always positive (e.g. 1234.56),
      "type": "credit" or "debit",
      "category": "one of: ${VALID_CATEGORIES}",
      "confidence": number between 0 and 1 — how certain the category is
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

/**
 * The structuring prompt: schema, rules and the statement text.
 * `Agents/statement_reader/spec.py` mirrors these rules — change both together.
 */
function buildExtractionPrompt(
  markdown: string,
  isInvestment: boolean
): string {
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
- accountSummary.statementStartDate: the first date of the statement period in YYYY-MM-DD format.
- accountSummary.accountNumber: the last 4 digits of the account or card number only — never the full number.
- accountSummary.bankName: the issuing institution as printed on the statement ("Scotiabank", "TD Canada Trust", "American Express"). Look at the logo text, the header, the return address and the fine print. Do not invent one from the account holder's name.
- accountSummary.cardName: CREDIT CARDS ONLY — the card's product name as printed, usually beside the logo or in the page header ("Scotiabank Passport Visa Infinite", "American Express Cobalt Card", "TD Cash Back Visa Infinite", "Tangerine Money-Back Credit Card"). Drop the account holder's name and the card number. null when no product name is printed, and always null for chequing/savings.
- CREDIT CARD STATEMENTS ONLY — these five fields drive the utilisation bar, the payment panel and the billing-cycle strip. Scan the whole document, including the payment-summary box on page 1 and any fine print:
  - accountSummary.creditLimit: labelled "Credit Limit", "Total Credit Limit", "Credit Line". A positive number. Do NOT use "Available Credit" — that is the limit minus the balance.
  - accountSummary.paymentDue: the FULL amount to pay by the due date, as printed: "Payment Due", "Amount Due", "Total Amount Due", "Balance Due", "Statement Balance". NOT the minimum payment. null when the statement prints only a New Balance.
  - accountSummary.minimumPayment: labelled "Minimum Payment", "Minimum Payment Due", "Minimum Amount Due". A positive number.
  - accountSummary.paymentDueDate: labelled "Payment Due Date", "Due Date", "Payment Due By". YYYY-MM-DD. It falls AFTER the statement period, usually 21-25 days after the closing date — if the printed date has no year, infer the year so that the due date lands after statementEndDate.
  - accountSummary.statementCloseDate: labelled "Statement Closing Date", "Statement Date", "Closing Date", "Cycle Close". YYYY-MM-DD. This is normally the same as statementEndDate; return it anyway so the billing cycle is explicit.
  - accountSummary.interestRate: the ANNUAL purchase interest rate as a percentage number, e.g. 20.99 for "20.99%". Labelled "Annual Interest Rate", "Purchase APR", "Interest Rate". Use the purchase rate, not the cash-advance rate. Never return it as a decimal fraction (0.2099 is wrong).
  - Return null for any of these that genuinely does not appear. Never guess a credit limit or a due date.
- For chequing/savings statements, leave creditLimit, paymentDue, minimumPayment, paymentDueDate, statementCloseDate and interestRate as null.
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
- confidence: how certain you are of the category. 0.9+ when the merchant is unmistakable,
  0.5-0.7 when inferring from a partial or cryptic description, below 0.5 when guessing.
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

  return `You are a financial data extractor. The text below is a bank statement extracted via OCR in markdown format.

Extract all data and return a JSON object matching this exact schema:
${schema}

Rules:
${rules}

Bank statement markdown:
${markdown}`;
}

/** Strips the code fences some models wrap JSON in despite being told not to. */
function parseModelJson(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  return JSON.parse(cleaned) as Record<string, unknown>;
}

async function parseMarkdownWithMistral(
  markdown: string,
  isInvestment: boolean
): Promise<Record<string, unknown>> {
  const client = getMistralClient();

  const response = await client.chat.complete({
    model: "mistral-small-latest",
    messages: [{ role: "user", content: buildExtractionPrompt(markdown, isInvestment) }],
    responseFormat: { type: "json_object" },
  });

  const text =
    response.choices?.[0]?.message?.content ?? "{}";

  return parseModelJson(typeof text === "string" ? text : JSON.stringify(text));
}

// ── Public result type ──────────────────────────────────────────────────────

export interface MistralParseResult {
  rawMarkdown: string;
  transactions: Transaction[];
  holdings: InvestmentHolding[];
  accountSummary: StatementSummary;
}

/**
 * Statement header values. Everything here is optional: a chequing statement
 * carries none of the card fields, and OCR quality varies by issuer. The
 * screens that consume these render an em dash when a field is missing, so a
 * null is always safer than a guess.
 */
export interface StatementSummary {
  accountHolder?: string;
  accountNumber?: string;
  /** Issuing institution — populates `accounts.institution`. */
  bankName?: string;
  /** Credit cards only: product name, e.g. "Passport Visa Infinite" — populates `accounts.card_name`. */
  cardName?: string;
  statementPeriod?: string;
  statementStartDate?: string;
  statementEndDate?: string;
  previousBalance?: number;
  closingBalance?: number;
  /** Credit cards only — drives the utilisation bar and the 30% marker. */
  creditLimit?: number;
  /** What to pay by the due date. Usually the closing balance, but not with instalment plans. */
  paymentDue?: number;
  minimumPayment?: number;
  paymentDueDate?: string;
  statementCloseDate?: string;
  /** Annual purchase rate as a percentage, e.g. 20.99. */
  interestRate?: number;
  /** Investment statements only. */
  totalValue?: number;
  statementDate?: string;
}

// ── Regex fallback: read header fields straight out of the OCR markdown ──────
//
// The structuring model misses header values when OCR flows a summary box into
// prose, and the card fields are the ones the Account detail screen depends on
// most. These scans are a second pass over the same markdown: label-anchored,
// deliberately narrow, and only ever used when the model returned nothing.

/** Lines are searched from the label onwards — a summary box often puts the
 *  value on the next line rather than the same one. */
const LOOKAHEAD = 2;

interface LabelScan {
  labels: string[];
  /** Skip a line containing any of these, e.g. the cash-advance rate. */
  exclude?: string[];
}

function* linesNearLabel(markdown: string, scan: LabelScan): Generator<string> {
  const lines = markdown.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const lower = lines[i].toLowerCase();
    if (!scan.labels.some((lbl) => lower.includes(lbl))) continue;
    if (scan.exclude?.some((ex) => lower.includes(ex))) continue;
    for (let j = i; j <= Math.min(i + LOOKAHEAD, lines.length - 1); j++) {
      yield lines[j];
    }
  }
}

function findAmountNearLabel(markdown: string, scan: LabelScan): number | undefined {
  for (const line of linesNearLabel(markdown, scan)) {
    const match = line.match(/\$?\s*([\d,]+\.\d{2})/);
    if (!match) continue;
    const value = parseFloat(match[1].replace(/,/g, ""));
    if (value > 0) return value;
  }
  return undefined;
}

function findRateNearLabel(markdown: string, scan: LabelScan): number | undefined {
  for (const line of linesNearLabel(markdown, scan)) {
    const match = line.match(/(\d{1,2}(?:\.\d{1,3})?)\s*%/);
    if (!match) continue;
    const value = parseFloat(match[1]);
    // A purchase APR outside this range is an OCR artefact, not a rate.
    if (value > 0 && value <= 60) return value;
  }
  return undefined;
}

const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

function monthIndex(name: string): number {
  const lower = name.toLowerCase();
  return MONTHS.findIndex((m) => m.startsWith(lower.slice(0, 3)));
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Parses the date forms Canadian statements actually print. Numeric
 * `DD/MM` vs `MM/DD` is ambiguous and silently wrong half the time, so it is
 * left to the structuring model rather than guessed here.
 *
 * `after` supplies the year for a date printed without one (card due dates
 * often are) — the result is pushed to the next year if that is what it takes
 * to land after the reference date.
 */
function parseStatementDate(text: string, after?: string): string | undefined {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const monthName = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  // `(?!\d)` keeps "31 January 2026" out of the month-first branch, which would
  // otherwise read the "20" of the year as the day and lose the date entirely.
  const dayPart = "(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?";
  const yearPart = "(?:,?\\s+(\\d{4}))?";
  const named =
    text.match(new RegExp(`\\b${monthName}\\.?\\s+${dayPart}${yearPart}`, "i")) ??
    text.match(new RegExp(`\\b${dayPart}\\s+${monthName}\\.?${yearPart}`, "i"));
  if (!named) return undefined;

  const isMonthFirst = Number.isNaN(Number(named[1]));
  const month = monthIndex(isMonthFirst ? named[1] : named[2]);
  const day = Number(isMonthFirst ? named[2] : named[1]);
  if (month < 0 || !day || day > 31) return undefined;

  let year = named[3] ? Number(named[3]) : undefined;
  if (!year) {
    if (!after) return undefined;
    year = Number(after.slice(0, 4));
    // No year printed: assume the same year as the reference date, rolling
    // forward when that would put the date before it (Dec close → Jan due).
    if (`${year}-${pad(month + 1)}-${pad(day)}` < after) year += 1;
  }

  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function findDateNearLabel(markdown: string, scan: LabelScan, after?: string): string | undefined {
  for (const line of linesNearLabel(markdown, scan)) {
    const parsed = parseStatementDate(line, after);
    if (parsed) return parsed;
  }
  return undefined;
}

const CLOSING_BALANCE_LABELS: LabelScan = {
  labels: [
    "account closing balance",
    "closing balance",
    "ending balance",
    "balance at end of period",
    "new balance",
  ],
};

const PREVIOUS_BALANCE_LABELS: LabelScan = {
  labels: [
    "previous statement balance",
    "previous balance",
    "previous month balance",
    "last statement balance",
    "balance from previous statement",
    "balance forward",
    "opening balance",
  ],
};

const CREDIT_LIMIT_LABELS: LabelScan = {
  labels: ["total credit limit", "credit limit", "credit line"],
  // "Available credit" is the limit minus the balance — a different number.
  exclude: ["available"],
};

const MINIMUM_PAYMENT_LABELS: LabelScan = {
  labels: ["minimum payment", "minimum amount due", "minimum due"],
};

const PAYMENT_DUE_LABELS: LabelScan = {
  labels: ["payment due date", "payment due by", "payment due", "due date"],
};

const STATEMENT_CLOSE_LABELS: LabelScan = {
  labels: ["statement closing date", "statement close date", "closing date", "cycle close", "statement date"],
};

const INTEREST_RATE_LABELS: LabelScan = {
  labels: ["annual interest rate", "purchase apr", "interest rate", "annual percentage rate"],
  // Cash-advance and balance-transfer rates sit beside the purchase rate and
  // are usually higher — reading one as the purchase APR overstates interest.
  exclude: ["cash advance", "balance transfer"],
};

// ── Value coercion ──────────────────────────────────────────────────────────

/** The structuring model returns null, "", 0 and "1,234.56" interchangeably. */
function positiveNumber(value: unknown): number | undefined {
  const n = typeof value === "string" ? Number(value.replace(/[$,\s]/g, "")) : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.abs(n) : undefined;
}

/** An APR, normalised to a percentage. Rejects anything outside a card's range. */
function percentage(value: unknown): number | undefined {
  const n = positiveNumber(value);
  if (n === undefined) return undefined;
  // The schema asks for 20.99, but the model sometimes returns 0.2099.
  const rate = n < 1 ? n * 100 : n;
  return rate <= 60 ? Math.round(rate * 1000) / 1000 : undefined;
}

function isoDateString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : parseStatementDate(trimmed);
}

/** A printed name. Models sometimes answer "null" or "N/A" as a string. */
function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const t = value.trim().replace(/\s+/g, " ");
  return t && !/^(null|none|n\/?a|unknown)$/i.test(t) ? t.slice(0, 120) : undefined;
}

/** Statements print full card numbers; only the last four are ever displayed. */
function lastFourDigits(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const digits = String(value).replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : undefined;
}

// ── Main entry point ────────────────────────────────────────────────────────

export async function parsePDFWithMistral(
  pdfBuffer: Buffer,
  accountType: AccountType,
  accountName: string,
  uploadId: string
): Promise<MistralParseResult> {
  // The statement reader agent does both steps (Tesseract + model) and checks
  // its own work; its output goes through the same normaliser as ours.
  if (isStatementAgentConfigured()) {
    const agent = await readStatementWithAgent(pdfBuffer, accountType);
    return normalizeStatement(agent.rawText, agent.extraction, accountType, accountName, uploadId);
  }

  // Step 1: OCR
  const rawMarkdown = await extractMarkdownFromPDF(pdfBuffer);

  // Step 2: Chat parse
  const parsed = await parseMarkdownWithMistral(rawMarkdown, accountType === "investment");

  return normalizeStatement(rawMarkdown, parsed, accountType, accountName, uploadId);
}

/**
 * Turns the structuring model's raw JSON into what the app stores: coerced
 * numbers and dates, last-four masks, card-only cycle fields, label-scan
 * fallbacks over `rawMarkdown`, validated categories and clamped confidence.
 *
 * Independent of where the text and the JSON came from, so the
 * statement-reader agent's output goes through the same rules as an upload.
 */
export function normalizeStatement(
  rawMarkdown: string,
  parsed: Record<string, unknown>,
  accountType: AccountType,
  accountName: string,
  uploadId: string
): MistralParseResult {
  const isInvestment = accountType === "investment";
  const accountId = accountName.toLowerCase().replace(/\s+/g, "-");

  const summary = (parsed.accountSummary ?? {}) as Record<string, unknown>;

  // Each header field: take the model's value when it's plausible, otherwise
  // scan the raw OCR markdown for the label. The model reads a summary box the
  // regex can't, the regex survives OCR flowing that box into prose.
  const amount = (key: string, scan: LabelScan) =>
    positiveNumber(summary[key]) ?? findAmountNearLabel(rawMarkdown, scan);

  // No label fallback for the end date: a "statement period" line carries two
  // dates and a label scan would just as happily return the period's start,
  // which would misdate the balance snapshot. The confirm route already falls
  // back to the latest transaction date when this is missing.
  const statementEndDate = isoDateString(summary.statementEndDate);

  const isCard = accountType === "credit_card";

  const result: MistralParseResult = {
    rawMarkdown,
    transactions: [],
    holdings: [],
    accountSummary: {
      accountHolder:    summary.accountHolder   as string | undefined,
      accountNumber:    lastFourDigits(summary.accountNumber),
      bankName:         text(summary.bankName),
      statementPeriod:  summary.statementPeriod as string | undefined,
      statementStartDate: isoDateString(summary.statementStartDate),
      statementEndDate,
      previousBalance:  amount("previousBalance", PREVIOUS_BALANCE_LABELS),
      closingBalance:   amount("closingBalance", CLOSING_BALANCE_LABELS),

      // Card-cycle fields: only meaningful on a credit-card statement, and a
      // stray "credit limit" on a chequing statement would corrupt the
      // utilisation bar, so they are not read at all for other account types.
      cardName:         isCard ? text(summary.cardName) : undefined,
      creditLimit:      isCard ? amount("creditLimit", CREDIT_LIMIT_LABELS) : undefined,
      // No label scan: "Payment Due" sits beside the minimum and the date on
      // most statements, and the closing balance is the right fallback anyway.
      paymentDue:       isCard ? positiveNumber(summary.paymentDue) : undefined,
      minimumPayment:   isCard ? amount("minimumPayment", MINIMUM_PAYMENT_LABELS) : undefined,
      paymentDueDate:   isCard
        ? isoDateString(summary.paymentDueDate) ??
          findDateNearLabel(rawMarkdown, PAYMENT_DUE_LABELS, statementEndDate)
        : undefined,
      statementCloseDate: isCard
        ? isoDateString(summary.statementCloseDate) ??
          findDateNearLabel(rawMarkdown, STATEMENT_CLOSE_LABELS) ??
          statementEndDate
        : undefined,
      interestRate:     isCard
        ? (percentage(summary.interestRate) ?? findRateNearLabel(rawMarkdown, INTEREST_RATE_LABELS))
        : undefined,

      totalValue:       summary.totalValue    as number | undefined,
      statementDate:    summary.statementDate as string | undefined,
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
        const matched = validCategories.has(aiCategory);
        const category = matched
          ? (aiCategory as import("./types").TransactionCategory)
          : categorizeTransaction(String(t.description ?? ""));

        // Keyword fallback is a rule, not a judgement — score it mid-range so
        // the import review queue surfaces it instead of trusting it silently.
        const rawConfidence = Number(t.confidence);
        const confidence = !matched
          ? 0.5
          : Number.isFinite(rawConfidence)
            ? Math.max(0, Math.min(1, rawConfidence))
            : 0.8;

        return {
          id: uuidv4(),
          date: String(t.date ?? new Date().toISOString().split("T")[0]),
          description: String(t.description ?? "").trim(),
          amount: Math.abs(Number(t.amount)),
          type: t.type === "credit" ? "credit" : "debit",
          category,
          confidence,
          accountType,
          accountName,
          uploadId,
        };
      });
  }

  return result;
}

