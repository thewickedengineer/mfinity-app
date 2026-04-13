import { NextResponse } from "next/server";
import { getAccounts, getHoldings, recalculateAllAccountBalances } from "@/lib/store";
import { auth } from "@/lib/auth";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  const [accounts, holdings] = await Promise.all([
    getAccounts(userId, isAdmin),
    getHoldings(userId, isAdmin),
  ]);
  return NextResponse.json({ accounts, holdings });
}

// POST /api/accounts/recalculate — recompute all account balances from transaction history.
// Admin recalculates every user's accounts; regular users recalculate only their own.
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  await recalculateAllAccountBalances(userId, isAdmin);

  const accounts = await getAccounts(userId, isAdmin);
  return NextResponse.json({ success: true, accounts });
}
