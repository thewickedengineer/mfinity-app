import { NextRequest, NextResponse } from "next/server";
import { getTransactions, clearAccountTransactions } from "@/lib/store";
import { getMonthKey } from "@/lib/utils";
import { auth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  const url = new URL(request.url);
  const month = url.searchParams.get("month");
  const category = url.searchParams.get("category");
  const accountType = url.searchParams.get("accountType");
  const limit = parseInt(url.searchParams.get("limit") || "100");

  let transactions = await getTransactions(userId, isAdmin);

  if (month) transactions = transactions.filter((t) => getMonthKey(t.date) === month);
  if (category) transactions = transactions.filter((t) => t.category === category);
  if (accountType) transactions = transactions.filter((t) => t.accountType === accountType);

  transactions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return NextResponse.json({ transactions: transactions.slice(0, limit), total: transactions.length });
}

// DELETE /api/transactions?accountName=...&month=YYYY-MM
export async function DELETE(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  const url = new URL(request.url);
  const accountName = url.searchParams.get("accountName");
  const month = url.searchParams.get("month");

  if (!accountName || !month) {
    return NextResponse.json({ error: "accountName and month are required" }, { status: 400 });
  }

  const deleted = await clearAccountTransactions(accountName, month, userId, isAdmin);
  return NextResponse.json({ deleted });
}
