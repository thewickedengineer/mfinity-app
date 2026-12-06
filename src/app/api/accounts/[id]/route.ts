import { NextRequest, NextResponse } from "next/server";
import { getAccountById, updateAccountMeta, type AccountMetaPatch } from "@/lib/store";
import { getViewer } from "@/lib/session";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const account = await getAccountById(id, viewer.userId, viewer.isAdmin);
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ account });
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = (await request.json()) as Record<string, unknown>;
  const patch: AccountMetaPatch = {};

  for (const key of ["institution", "mask"] as const) {
    if (key in body) {
      const v = body[key];
      if (v !== null && typeof v !== "string") {
        return NextResponse.json({ error: `${key} must be text` }, { status: 400 });
      }
      patch[key] = v as string | null;
    }
  }

  for (const key of ["statementCloseDate", "paymentDueDate"] as const) {
    if (key in body) {
      const v = body[key];
      if (v !== null && (typeof v !== "string" || !ISO_DATE.test(v))) {
        return NextResponse.json({ error: `${key} must be YYYY-MM-DD` }, { status: 400 });
      }
      patch[key] = v as string | null;
    }
  }

  for (const key of ["creditLimit", "minimumPayment", "interestRate"] as const) {
    if (key in body) {
      const v = body[key];
      if (v !== null && (typeof v !== "number" || !Number.isFinite(v) || v < 0)) {
        return NextResponse.json({ error: `${key} must be a positive number` }, { status: 400 });
      }
      patch[key] = v as number | null;
    }
  }

  const account = await updateAccountMeta(id, patch, viewer.userId, viewer.isAdmin);
  if (!account) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ account });
}
