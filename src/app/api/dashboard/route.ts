import { NextRequest, NextResponse } from "next/server";
import { getTransactions, getAccounts, getHoldings } from "@/lib/store";
import { getMonthKey } from "@/lib/utils";
import { auth } from "@/lib/auth";
import type { DashboardData, TransactionCategory } from "@/lib/types";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  const url = new URL(request.url);
  const year = parseInt(url.searchParams.get("year") || String(new Date().getFullYear()), 10);

  const [transactions, accounts, holdings] = await Promise.all([
    getTransactions(userId, isAdmin),
    getAccounts(userId, isAdmin),
    getHoldings(userId, isAdmin),
  ]);

  const cashAccounts = accounts.filter((a) => a.type !== "investment");
  const totalCashBalance = cashAccounts.reduce((sum, a) => sum + a.balance, 0);
  const totalInvestmentValue = holdings.reduce((sum, h) => sum + h.marketValue, 0);
  const netWorth = totalCashBalance + totalInvestmentValue;

  // All transactions for the selected year
  const yearTransactions = transactions.filter((t) => t.date.startsWith(`${year}`));
  const currentYearSpending = yearTransactions
    .filter((t) => t.type === "debit")
    .reduce((sum, t) => sum + t.amount, 0);
  const currentYearIncome = yearTransactions
    .filter((t) => t.type === "credit")
    .reduce((sum, t) => sum + t.amount, 0);

  // Category breakdown for the selected year
  const categoryMap = new Map<TransactionCategory, number>();
  yearTransactions
    .filter((t) => t.type === "debit")
    .forEach((t) => {
      categoryMap.set(t.category, (categoryMap.get(t.category) || 0) + t.amount);
    });

  const spendingByCategory = Array.from(categoryMap.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      percentage: currentYearSpending > 0 ? (amount / currentYearSpending) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Monthly trend: all 12 months of the selected year
  // For the current year, only show months up to today
  const now = new Date();
  const maxMonth = year === now.getFullYear() ? now.getMonth() : 11;
  const monthlyTrend: { month: string; income: number; spending: number }[] = [];
  for (let m = 0; m <= maxMonth; m++) {
    const d = new Date(year, m, 1);
    const mk = getMonthKey(d.toISOString());
    const label = d.toLocaleDateString("en-US", { month: "short" });
    const mt = yearTransactions.filter((t) => getMonthKey(t.date) === mk);
    monthlyTrend.push({
      month: label,
      income: mt.filter((t) => t.type === "credit").reduce((s, t) => s + t.amount, 0),
      spending: mt.filter((t) => t.type === "debit").reduce((s, t) => s + t.amount, 0),
    });
  }

  const recentTransactions = [...yearTransactions]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 10);

  const data: DashboardData = {
    totalCashBalance,
    totalInvestmentValue,
    currentYearSpending,
    currentYearIncome,
    netWorth,
    spendingByCategory,
    monthlyTrend,
    recentTransactions,
    accounts,
  };

  return NextResponse.json(data);
}
