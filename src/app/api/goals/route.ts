import { NextRequest, NextResponse } from "next/server";
import { getViewer } from "@/lib/session";
import { deleteCategoryGoal, getCategoryGoals, upsertCategoryGoal } from "@/lib/store";
import { CATEGORY_CONFIG, type TransactionCategory } from "@/lib/types";

const VALID = new Set(Object.keys(CATEGORY_CONFIG));

export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const goals = await getCategoryGoals(viewer.userId, viewer.isAdmin);
  return NextResponse.json({ goals });
}

/** Creates or updates the cap for a category — one cap per category per user. */
export async function PUT(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json()) as { category?: unknown; monthlyCap?: unknown; note?: unknown };

  if (typeof body.category !== "string" || !VALID.has(body.category)) {
    return NextResponse.json({ error: "Unknown category" }, { status: 400 });
  }
  if (typeof body.monthlyCap !== "number" || !Number.isFinite(body.monthlyCap) || body.monthlyCap <= 0) {
    return NextResponse.json({ error: "Cap must be a positive number" }, { status: 400 });
  }

  await upsertCategoryGoal(
    {
      category: body.category as TransactionCategory,
      monthlyCap: body.monthlyCap,
      note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : undefined,
    },
    viewer.userId
  );

  const goals = await getCategoryGoals(viewer.userId, viewer.isAdmin);
  return NextResponse.json({ goals });
}

export async function DELETE(request: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const category = new URL(request.url).searchParams.get("category");
  if (!category || !VALID.has(category)) {
    return NextResponse.json({ error: "Unknown category" }, { status: 400 });
  }

  await deleteCategoryGoal(category as TransactionCategory, viewer.userId, viewer.isAdmin);
  const goals = await getCategoryGoals(viewer.userId, viewer.isAdmin);
  return NextResponse.json({ goals });
}
