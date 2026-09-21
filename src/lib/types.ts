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
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  currency: string;
  /** ISO date (YYYY-MM-DD) of the statement the balance was taken from */
  balanceDate?: string;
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
