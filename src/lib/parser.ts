import { v4 as uuidv4 } from "uuid";
import type { Transaction, AccountType, TransactionCategory, InvestmentHolding } from "./types";

const CATEGORY_KEYWORDS: Record<TransactionCategory, string[]> = {
  salary: ["salary", "payroll", "wages", "direct deposit", "income"],
  investment: ["invest", "mutual fund", "sip", "stock", "equity", "trading", "brokerage", "zerodha", "groww", "demat"],
  food_dining: ["restaurant", "dining", "food", "swiggy", "zomato", "uber eats", "doordash", "pizza", "mcdonald", "subway", "kfc", "dominos"],
  shopping: ["amazon", "flipkart", "myntra", "walmart", "target", "shopping", "store", "mall", "retail", "ebay"],
  health: ["hospital", "pharmacy", "medical", "doctor", "health", "clinic", "dental", "lab", "apollo", "medplus"],
  cafe: ["cafe", "coffee", "starbucks", "costa", "tim hortons", "tea", "bakery"],
  activities: ["gym", "fitness", "sport", "yoga", "swim", "club", "recreation"],
  insurance: ["insurance", "insur", "allstate", "manulife", "sunlife", "desjardins", "intact"],
  education: ["school", "university", "college", "tuition", "course", "udemy", "coursera", "education", "book"],
  money_transfer: ["transfer", "e-transfer", "interac", "wire", "upi", "neft", "imps", "rtgs", "etransfer"],
  bills_utilities: ["electricity", "water", "gas", "internet", "phone", "mobile", "bill", "utility", "hydro", "telecom", "airtel", "jio", "rogers"],
  transport: ["uber", "lyft", "ola", "taxi", "fuel", "gas station", "petrol", "diesel", "metro", "transit", "parking", "toll"],
  entertainment: ["netflix", "spotify", "movie", "theatre", "disney", "prime video", "hulu", "gaming", "steam", "cinema"],
  groceries: ["grocery", "supermarket", "costco", "loblaws", "no frills", "freshco", "metro grocery", "big bazaar", "dmart"],
  rent_mortgage: ["rent", "mortgage", "lease", "housing"],
  interest: ["interest earned", "interest credit", "int cr", "interest paid"],
  dividend: ["dividend", "div credit"],
  refund: ["refund", "cashback", "reversal", "chargeback"],
  other: [],
};

export function categorizeTransaction(description: string): TransactionCategory {
  const lower = description.toLowerCase();
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (category === "other") continue;
    if (keywords.some((kw) => lower.includes(kw))) {
      return category as TransactionCategory;
    }
  }
  return "other";
}

function parseAmount(value: string | number): number {
  if (typeof value === "number") return Math.abs(value);
  const cleaned = value.replace(/[^0-9.\-,]/g, "").replace(/,/g, "");
  return Math.abs(parseFloat(cleaned)) || 0;
}

function parseDate(value: string | number): string {
  if (typeof value === "number") {
    // Excel serial date
    const date = new Date((value - 25569) * 86400 * 1000);
    return date.toISOString().split("T")[0];
  }
  const str = String(value).trim();

  // Try common date formats
  const formats = [
    /(\d{4})-(\d{2})-(\d{2})/, // YYYY-MM-DD
    /(\d{2})\/(\d{2})\/(\d{4})/, // MM/DD/YYYY or DD/MM/YYYY
    /(\d{2})-(\d{2})-(\d{4})/, // DD-MM-YYYY
  ];

  for (const fmt of formats) {
    const match = str.match(fmt);
    if (match) {
      const d = new Date(str);
      if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
    }
  }

  const d = new Date(str);
  if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  return new Date().toISOString().split("T")[0];
}

export function parseCSVFromPDF(text: string, accountType: AccountType, accountName: string, uploadId: string): Transaction[] {
  const transactions: Transaction[] = [];
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  // Try to detect tabular data from PDF text
  const datePattern = /\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{4}[\/-]\d{2}[\/-]\d{2}|\w{3}\s+\d{1,2},?\s+\d{4}/;
  const amountPattern = /[\$₹€£]?\s*[\d,]+\.?\d{0,2}/;

  for (const line of lines) {
    const dateMatch = line.match(datePattern);
    if (!dateMatch) continue;

    const amounts = line.match(new RegExp(amountPattern.source, "g"));
    if (!amounts || amounts.length === 0) continue;

    const dateStr = dateMatch[0];
    const description = line
      .replace(dateMatch[0], "")
      .replace(new RegExp(amountPattern.source, "g"), "")
      .replace(/\s+/g, " ")
      .trim();

    if (!description || description.length < 2) continue;

    // Last amount is typically the main amount
    const amountStr = amounts[amounts.length - 1];
    const amount = parseAmount(amountStr);
    if (amount === 0) continue;

    // Determine if debit or credit
    let type: "credit" | "debit" = "debit";
    const lowerLine = line.toLowerCase();
    if (amounts.length >= 2) {
      // If there are credit/debit columns, check position
      type = lowerLine.includes("cr") || lowerLine.includes("credit") ? "credit" : "debit";
    } else if (accountType === "credit_card") {
      type = amount < 0 ? "credit" : "debit"; // negative on CC = payment/refund
    } else {
      type = lowerLine.includes("cr") || lowerLine.includes("deposit") || lowerLine.includes("credit") ? "credit" : "debit";
    }

    transactions.push({
      id: uuidv4(),
      date: parseDate(dateStr),
      description,
      amount,
      type,
      category: categorizeTransaction(description),
      accountType,
      accountName,
      uploadId,
    });
  }

  return transactions;
}

interface ExcelRow {
  [key: string]: string | number | undefined;
}

export function parseExcelTransactions(rows: ExcelRow[], accountType: AccountType, accountName: string, uploadId: string): Transaction[] {
  const transactions: Transaction[] = [];

  // Detect column names
  const headers = Object.keys(rows[0] || {}).map((h) => h.toLowerCase());
  const dateCol = headers.find((h) => ["date", "transaction date", "txn date", "posting date", "trade date", "value date"].some((d) => h.includes(d)));
  const descCol = headers.find((h) => ["description", "narration", "particulars", "details", "memo", "remarks", "transaction details"].some((d) => h.includes(d)));
  const amountCol = headers.find((h) => h === "amount" || h === "transaction amount" || h === "txn amount");
  const debitCol = headers.find((h) => ["debit", "withdrawal", "dr", "debit amount"].some((d) => h.includes(d)));
  const creditCol = headers.find((h) => ["credit", "deposit", "cr", "credit amount"].some((d) => h.includes(d)));

  // Find original header names (case-preserved)
  const origHeaders = Object.keys(rows[0] || {});
  const findOrig = (lowerKey: string | undefined) => origHeaders.find((h) => h.toLowerCase() === lowerKey) || "";

  for (const row of rows) {
    const dateKey = findOrig(dateCol);
    const descKey = findOrig(descCol);
    const rawDate = row[dateKey];
    const rawDesc = row[descKey];

    if (!rawDate || !rawDesc) continue;

    // Skip opening/closing balance summary rows — they are snapshots, not transactions
    const descLower = String(rawDesc).trim().toLowerCase();
    const isBalanceLine = [
      "opening balance", "closing balance", "previous balance",
      "balance forward", "balance brought forward", "balance b/f",
      "balance c/f", "brought forward", "carried forward",
    ].some((kw) => descLower.includes(kw));
    if (isBalanceLine) continue;

    let amount = 0;
    let type: "credit" | "debit" = "debit";

    if (amountCol) {
      const rawAmt = row[findOrig(amountCol)];
      if (rawAmt !== undefined) {
        amount = parseAmount(String(rawAmt));
        // Positive amount = money out (debit/spending).
        // Negative amount = money in (credit: payment, refund, or deposit).
        // This applies to all account types including credit cards — a negative line
        // on a CC statement is always a payment or refund credited to the account.
        type = Number(rawAmt) >= 0 ? "debit" : "credit";
      }
    } else if (debitCol || creditCol) {
      const rawDebit = debitCol ? row[findOrig(debitCol)] : undefined;
      const rawCredit = creditCol ? row[findOrig(creditCol)] : undefined;
      if (rawDebit && parseAmount(String(rawDebit)) > 0) {
        amount = parseAmount(String(rawDebit));
        type = "debit";
      } else if (rawCredit && parseAmount(String(rawCredit)) > 0) {
        amount = parseAmount(String(rawCredit));
        type = "credit";
      }
    }

    if (amount === 0) continue;

    transactions.push({
      id: uuidv4(),
      date: parseDate(String(rawDate)),
      description: String(rawDesc).trim(),
      amount,
      type,
      category: categorizeTransaction(String(rawDesc)),
      accountType,
      accountName,
      uploadId,
    });
  }

  return transactions;
}

export function parseInvestmentData(rows: ExcelRow[], accountId: string): InvestmentHolding[] {
  const holdings: InvestmentHolding[] = [];
  const headers = Object.keys(rows[0] || {}).map((h) => h.toLowerCase());
  const origHeaders = Object.keys(rows[0] || {});
  const findOrig = (lowerKey: string | undefined) => origHeaders.find((h) => h.toLowerCase() === lowerKey) || "";

  const symbolCol = headers.find((h) => ["symbol", "ticker", "stock", "scrip", "isin"].some((d) => h.includes(d)));
  const nameCol = headers.find((h) => ["name", "company", "stock name", "security"].some((d) => h.includes(d)));
  const qtyCol = headers.find((h) => ["quantity", "qty", "shares", "units"].some((d) => h.includes(d)));
  const avgCostCol = headers.find((h) => ["avg", "average", "cost", "buy price", "purchase price"].some((d) => h.includes(d)));
  const priceCol = headers.find((h) => ["current", "market price", "ltp", "last price", "cmp"].some((d) => h.includes(d)));
  const valueCol = headers.find((h) => ["market value", "current value", "value", "present value"].some((d) => h.includes(d)));

  for (const row of rows) {
    const symbol = String(row[findOrig(symbolCol)] || "").trim();
    const name = String(row[findOrig(nameCol)] || symbol).trim();
    if (!symbol && !name) continue;

    const quantity = parseAmount(String(row[findOrig(qtyCol)] || "0"));
    const avgCost = parseAmount(String(row[findOrig(avgCostCol)] || "0"));
    const currentPrice = parseAmount(String(row[findOrig(priceCol)] || "0"));
    const marketValue = valueCol ? parseAmount(String(row[findOrig(valueCol)] || "0")) : quantity * currentPrice;

    if (quantity === 0 && marketValue === 0) continue;

    holdings.push({
      id: uuidv4(),
      symbol: symbol || name.substring(0, 6).toUpperCase(),
      name,
      quantity,
      avgCost,
      currentPrice,
      marketValue,
      gainLoss: marketValue - quantity * avgCost,
      accountId,
    });
  }

  return holdings;
}
