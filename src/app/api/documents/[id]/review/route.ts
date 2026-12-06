import { NextRequest, NextResponse } from "next/server";
import { AlreadyReviewed, findAlreadyAdded, getDocument } from "@/lib/store";
import { getViewer } from "@/lib/session";
import { saveReviewedStatement } from "@/lib/statement-save";
import { CATEGORY_CONFIG, REVIEW_THRESHOLD } from "@/lib/types";
import type { ReviewDecision, StatementFacts, Transaction } from "@/lib/types";

class BadReview extends Error {}

function isoDate(value: unknown): string {
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadReview("The payment due date is not a valid date");
  }
  return value;
}

function positiveAmount(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value >= 1e12) {
    throw new BadReview(`${what} must be an amount above zero`);
  }
  return Math.round(value * 100) / 100;
}

function applyDecision(t: Transaction, d: ReviewDecision): Transaction {
  return {
    ...t,
    amount: d.amount === undefined ? t.amount : positiveAmount(d.amount, t.description),
    type: d.type === "credit" || d.type === "debit" ? d.type : t.type,
    category: d.category && d.category in CATEGORY_CONFIG ? d.category : t.category,
    needsReview: !d.confirmed && (t.confidence ?? 1) < REVIEW_THRESHOLD,
  };
}

/**
 * Saves a review. The client sends its decisions — which rows, corrected
 * amounts, category, the payment due — and everything else comes from the
 * stored result.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const found = await getDocument(id, viewer.userId);
    if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const { document, result } = found;
    if (document.status === "reviewed") throw new AlreadyReviewed("This statement has already been reviewed");
    if (document.status !== "processed" || !result) {
      return NextResponse.json({ error: "This statement isn't ready to review" }, { status: 409 });
    }

    const body = (await request.json()) as {
      rows?: ReviewDecision[];
      paymentDue?: number;
      paymentDueDate?: string | null;
    };
    const decisions = new Map((Array.isArray(body.rows) ? body.rows : []).map((d) => [d.id, d]));
    const pick = (test: (d: ReviewDecision) => boolean) =>
      result.transactions.flatMap((t) => {
        const d = decisions.get(t.id);
        return d && test(d) ? [applyDecision(t, d)] : [];
      });

    const alreadyAdded = pick((d) => d.action === "already_added");
    const transactions = pick((d) => d.action === "save");

    // Another statement may have been saved since this page was opened. Rows
    // the user chose to keep despite a match are theirs to keep; a match they
    // haven't seen goes back to them. Nothing is dropped quietly.
    const seen = transactions.filter((t) => decisions.get(t.id)!.matchSeen);
    const unseen = transactions.filter((t) => !decisions.get(t.id)!.matchSeen);
    const matches = await findAlreadyAdded([...alreadyAdded, ...seen, ...unseen], document.accountName, viewer.userId);
    const newMatches = unseen.filter((t) => matches.has(t.id)).map((t) => t.id);
    if (newMatches.length > 0) {
      return NextResponse.json(
        {
          error: `${newMatches.length} row${newMatches.length === 1 ? " was" : "s were"} added by another statement while this was open. Check the marked rows and save again.`,
          alreadyAdded: newMatches,
        },
        { status: 409 }
      );
    }

    const facts: StatementFacts = { ...result.facts };
    if (document.accountType === "credit_card") {
      if (body.paymentDue !== undefined) facts.paymentDue = positiveAmount(body.paymentDue, "Payment due");
      if (body.paymentDueDate !== undefined) {
        facts.paymentDueDate = body.paymentDueDate === null ? undefined : isoDate(body.paymentDueDate);
      }
    }

    const counts = await saveReviewedStatement(
      document,
      {
        facts,
        transactions,
        alreadyAdded,
        holdings: result.holdings.filter((h) => decisions.get(h.id)?.action === "save"),
      },
      viewer.userId
    );
    return NextResponse.json(counts);
  } catch (error) {
    if (error instanceof BadReview) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof AlreadyReviewed) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Review error:", error);
    return NextResponse.json({ error: "Could not save this statement" }, { status: 500 });
  }
}
