export type AccountType = "chequing" | "savings" | "credit_card" | "investment";

export type TransactionCategory =
  | "investment"
  | "food_dining"
  | "shopping"
  | "health"
  | "cafe"
  | "activities"
  | "insurance"
  | "education"
  | "money_transfer"
  | "bills_utilities"
  | "transport"
  | "entertainment"
  | "groceries"
  | "rent_mortgage"
  | "salary"
  | "interest"
  | "dividend"
  | "refund"
  | "other";

export interface Transaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: "credit" | "debit";
  category: TransactionCategory;
  accountType: AccountType;
  accountName: string;
  uploadId: string;
  notes?: string;
  isRecurring?: boolean;
  /** 0–1 categorisation confidence from the import pipeline. */
  confidence?: number;
  /** Saved below the confidence threshold without an explicit confirmation. */
  needsReview?: boolean;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  currency: string;
  /** ISO date (YYYY-MM-DD) of the statement the balance was taken from */
  balanceDate?: string;
  /** Bank or brokerage this account belongs to. */
  institution?: string;
  /** Last four digits, displayed as "•••• 4471". */
  mask?: string;
  /** Credit cards only — the card's product name, e.g. "Passport Visa Infinite". */
  cardName?: string;
  /** Credit cards only — drives the utilisation bar and the 30% marker. */
  creditLimit?: number;
  statementCloseDate?: string;
  /** What the latest statement asks for by the due date. */
  paymentDue?: number;
  paymentDueDate?: string;
  minimumPayment?: number;
  /** Annual interest rate as a percentage, e.g. 20.99. */
  interestRate?: number;
}

/** A point on the net-worth history behind the Overview sparkline. */
export interface BalanceSnapshot {
  accountId: string;
  asOf: string;
  balance: number;
}

/** A monthly spending cap on the Goals screen. */
export interface CategoryGoal {
  id: string;
  category: TransactionCategory;
  monthlyCap: number;
  note?: string;
}

export interface InvestmentHolding {
  id: string;
  symbol: string;
  name: string;
  quantity: number;
  avgCost: number;
  currentPrice: number;
  marketValue: number;
  gainLoss: number;
  accountId: string;
}

export interface Upload {
  id: string;
  filename: string;
  uploadDate: string;
  accountType: AccountType;
  accountName: string;
  transactionCount: number;
  periodStart: string;
  periodEnd: string;
}

/** Statement header values read alongside the rows. They fill in the account's
 *  institution, mask and billing cycle when the statement is reviewed. */
export interface StatementFacts {
  previousBalance?: number;
  closingBalance?: number;
  statementEndDate?: string;
  institution?: string;
  /** Credit cards only. */
  cardName?: string;
  mask?: string;
  creditLimit?: number;
  statementCloseDate?: string;
  paymentDue?: number;
  paymentDueDate?: string;
  minimumPayment?: number;
  interestRate?: number;
  /** Investment statements only. */
  totalValue?: number;
  statementDate?: string;
}

/**
 * pending → processing → processed → reviewed, one document at a time per user.
 * `failed` is the exit for a file that couldn't be read; it can be retried.
 */
export type DocumentStatus = "pending" | "processing" | "processed" | "reviewed" | "failed";

/** An uploaded statement in the queue. The file itself stays in the database. */
export interface StatementDocument {
  id: string;
  filename: string;
  fileSize: number;
  accountName: string;
  accountType: AccountType;
  status: DocumentStatus;
  /** Why it failed, when it did. */
  error?: string;
  /** Rows (or holdings) read from the file. Set once processed. */
  rowCount?: number;
  /** Rows reviewing it saved. Set once reviewed. */
  insertedCount?: number;
  /** Rows left out because an earlier statement had already added them. */
  skippedCount?: number;
  createdAt: string;
  /** When it reached its current status. */
  statusAt: string;
}

/** What processing read out of a document, kept until it is reviewed. */
export interface DocumentResult {
  transactions: Transaction[];
  holdings: InvestmentHolding[];
  facts: StatementFacts;
}

/** Saving is blocked while unconfirmed rows sit below this confidence. */
export const REVIEW_THRESHOLD = 0.8;

/** What the user decided about one row (or holding) on the review screen. */
export interface ReviewDecision {
  id: string;
  /** `already_added`: an earlier statement saved it; counted but not saved again. */
  action: "save" | "already_added" | "exclude";
  /** Kept although it matches a saved transaction. */
  matchSeen?: boolean;
  category?: TransactionCategory;
  confirmed?: boolean;
  amount?: number;
  type?: "credit" | "debit";
}

/** One document status change, shown under the header bell. */
export interface DocumentNotification {
  id: string;
  documentId: string;
  filename: string;
  status: DocumentStatus;
  createdAt: string;
  read: boolean;
}

export interface DashboardData {
  totalCashBalance: number;
  totalInvestmentValue: number;
  totalCreditCardOutstanding: number;
  currentYearSpending: number;
  currentYearIncome: number;
  investmentSpending: number;
  netWorth: number;
  spendingByCategory: { category: TransactionCategory; amount: number; percentage: number }[];
  monthlyTrend: { month: string; income: number; spending: number }[];
  recentTransactions: Transaction[];
  accounts: Account[];
}

export const CATEGORY_CONFIG: Record<TransactionCategory, { label: string; icon: string; color: string }> = {
  investment: { label: "Investment", icon: "TrendingUp", color: "#10b981" },
  food_dining: { label: "Food & Dining", icon: "UtensilsCrossed", color: "#f97316" },
  shopping: { label: "Shopping", icon: "ShoppingBag", color: "#8b5cf6" },
  health: { label: "Health", icon: "Heart", color: "#ef4444" },
  cafe: { label: "Cafe", icon: "Coffee", color: "#d97706" },
  activities: { label: "Activities", icon: "Dumbbell", color: "#ec4899" },
  insurance: { label: "Insurance", icon: "ShieldCheck", color: "#0284c7" },
  education: { label: "Education", icon: "GraduationCap", color: "#6366f1" },
  money_transfer: { label: "Money Transfer", icon: "ArrowLeftRight", color: "#0ea5e9" },
  bills_utilities: { label: "Bills & Utilities", icon: "Zap", color: "#eab308" },
  transport: { label: "Transport", icon: "Car", color: "#14b8a6" },
  entertainment: { label: "Entertainment", icon: "Film", color: "#a855f7" },
  groceries: { label: "Groceries", icon: "ShoppingCart", color: "#22c55e" },
  rent_mortgage: { label: "Rent / Mortgage", icon: "Home", color: "#64748b" },
  salary: { label: "Salary", icon: "Banknote", color: "#16a34a" },
  interest: { label: "Interest", icon: "Percent", color: "#0891b2" },
  dividend: { label: "Dividend", icon: "CircleDollarSign", color: "#059669" },
  refund: { label: "Refund", icon: "RotateCcw", color: "#2563eb" },
  other: { label: "Other", icon: "MoreHorizontal", color: "#94a3b8" },
};
