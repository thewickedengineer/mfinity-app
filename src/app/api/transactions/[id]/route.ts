import { NextRequest, NextResponse } from "next/server";
import { updateTransaction, deleteTransaction, setTransactionRecurring } from "@/lib/store";
import { auth } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  const body = await request.json();
  const patch: { category?: import("@/lib/types").TransactionCategory; notes?: string; amount?: number; type?: "credit" | "debit" } = {};
  if (body.category !== undefined) patch.category = body.category as import("@/lib/types").TransactionCategory;
  if (body.notes    !== undefined) patch.notes = String(body.notes);
  if (body.amount   !== undefined) {
    const amt = parseFloat(body.amount);
    if (!isNaN(amt) && amt > 0) patch.amount = amt;
  }
  if (body.type === "credit" || body.type === "debit") patch.type = body.type;

  const hasRecurringUpdate = body.isRecurring !== undefined;
  if (!hasRecurringUpdate && Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  if (hasRecurringUpdate) {
    await setTransactionRecurring(id, !!body.isRecurring, userId, isAdmin);
  }
  if (Object.keys(patch).length > 0) {
    await updateTransaction(id, patch, userId, isAdmin);
  }
  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const userId = session.user.id;
  const isAdmin = (session.user as { isAdmin?: boolean }).isAdmin ?? false;

  await deleteTransaction(id, userId, isAdmin);
  return NextResponse.json({ success: true });
}
