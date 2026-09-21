import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { addTransactions, upsertAccount, addUpload, propagateRecurring } from "@/lib/store";
import { auth } from "@/lib/auth";
import type { AccountType, Transaction } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const userId = session.user.id;
    const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

    const body = await request.json() as {
      transactions: Transaction[];
      accountName: string;
      accountType: AccountType;
      previousBalance?: number;
      closingBalance?: number;
      statementEndDate?: string;
    };

    const { accountName, accountType } = body;

    if (!body.transactions?.length) {
      return NextResponse.json({ success: true, inserted: 0, skipped: 0 });
    }

    const uploadId = uuidv4();
    const accountId = accountName.toLowerCase().replace(/\s+/g, "-");

    // Assign fresh IDs and a single uploadId so repeated confirms never clash
    const transactions: Transaction[] = body.transactions.map((t) => ({
      ...t,
      id: uuidv4(),
      uploadId,
    }));

    const { inserted, skipped } = await addTransactions(transactions, userId);

    // Propagate recurring status: for any confirmed-recurring transaction,
    // mark all existing matching transactions recurring too
    const recurringDescriptions = new Set<string>();
    for (const t of transactions) {
      if (t.isRecurring) {
        const key = `${t.description}|||${t.amount}`;
        if (!recurringDescriptions.has(key)) {
          recurringDescriptions.add(key);
          await propagateRecurring(t.description, t.amount, userId);
        }
      }
    }

    const credits = transactions.filter((t) => t.type === "credit").reduce((s, t) => s + t.amount, 0);
    const debits  = transactions.filter((t) => t.type === "debit").reduce((s, t) => s + t.amount, 0);
    const latestTxDate = [...transactions].sort((a, b) => b.date.localeCompare(a.date))[0]?.date;

    const statedClosingBalance = typeof body.closingBalance === "number" && body.closingBalance >= 0
      ? body.closingBalance
      : null;

    // Always update chequing/savings when we have an explicit closing balance from the statement.
    // For credit cards and when no closing balance is available, only update when new transactions were inserted.
    const hasExplicitClosingBalance = accountType !== "credit_card" && statedClosingBalance !== null;

    if (hasExplicitClosingBalance || inserted > 0) {
      let balance: number;
      let balanceDate: string | undefined;

      if (accountType === "credit_card") {
        // Outstanding = previous balance (from statement) + current spends − current payments
        const previousOutstanding = typeof body.previousBalance === "number" && body.previousBalance >= 0
          ? body.previousBalance : 0;
        balance = previousOutstanding + debits - credits;
        balanceDate = latestTxDate;
      } else {
        balance = statedClosingBalance !== null ? statedClosingBalance : credits - debits;
        balanceDate = body.statementEndDate ?? latestTxDate;
      }

      await upsertAccount({ id: accountId, name: accountName, type: accountType, balance, currency: "CAD", balanceDate }, userId);
    }

    const dates = transactions.map((t) => t.date).sort();
    await addUpload({
      id: uploadId,
      filename: `${accountName} (reviewed)`,
      uploadDate: new Date().toISOString(),
      accountType,
      accountName,
      transactionCount: inserted,
      periodStart: dates[0] ?? "",
      periodEnd: dates[dates.length - 1] ?? "",
    }, userId);

    return NextResponse.json({ success: true, inserted, skipped });
  } catch (error) {
    console.error("Confirm error:", error);
    const message = error instanceof Error ? error.message : "Failed to save transactions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
