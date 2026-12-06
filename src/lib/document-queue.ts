import { v4 as uuidv4 } from "uuid";
import {
  claimNextDocument, completeDocument, detectRecurringIds, failDocument, heartbeatDocument,
  requeueStaleDocuments, type ClaimedDocument,
} from "./store";
import { parseStatement } from "./statement-parse";

/** Well inside the 2-minute staleness cut-off in `requeueStaleDocuments`. */
const HEARTBEAT_MS = 20_000;

/**
 * A serverless function has minutes to live and one read can use most of them,
 * so on Vercel each run takes a single document and the browser's poll starts
 * the next. A long-running server just works through the queue.
 */
const STOP_CLAIMING_AFTER_MS = process.env.VERCEL ? 1_000 : Infinity;

// On globalThis so a dev hot reload doesn't forget a run in progress.
const g = globalThis as typeof globalThis & { __documentQueue?: Set<string> };
const running = (g.__documentQueue ??= new Set<string>());

/** Reads a user's pending documents, one at a time. Safe to call at any moment:
 *  a second call returns while the first is working. */
export async function runQueue(userId: string): Promise<void> {
  if (running.has(userId)) return;
  running.add(userId);
  const started = Date.now();
  try {
    do {
      await requeueStaleDocuments(userId);
      const doc = await claimNextDocument(userId, uuidv4());
      if (!doc) return;
      await processDocument(doc, userId);
    } while (Date.now() - started < STOP_CLAIMING_AFTER_MS);
  } catch (err) {
    // The database is unreachable; the document's heartbeat stops and it is
    // requeued on the next run.
    console.error("[queue] stopped:", err);
  } finally {
    running.delete(userId);
  }
}

async function processDocument(doc: ClaimedDocument, userId: string): Promise<void> {
  const heartbeat = setInterval(() => {
    heartbeatDocument(doc.id, doc.claimToken).catch((err) => console.warn("[queue] heartbeat failed:", err));
  }, HEARTBEAT_MS);

  try {
    const result = await parseStatement(
      { filename: doc.filename, content: doc.content }, doc.accountType, doc.accountName
    );
    if (result.transactions.length === 0 && result.holdings.length === 0) {
      throw new Error(
        doc.accountType === "investment" ? "No holdings were found in this file." : "No transactions were found in this file."
      );
    }

    const recurring = await detectRecurringIds(
      result.transactions.map((t) => ({ id: t.id, description: t.description, amount: t.amount, date: t.date })),
      userId
    );
    result.transactions = result.transactions.map((t) => ({
      ...t,
      isRecurring: recurring.has(t.id) || (t.isRecurring ?? false),
    }));

    if (!(await completeDocument(doc.id, doc.claimToken, result))) {
      console.warn(`[queue] ${doc.id} was removed or requeued while it was being read; result discarded`);
    }
  } catch (err) {
    console.error(`[queue] ${doc.id} failed:`, err);
    await failDocument(doc.id, doc.claimToken, err instanceof Error ? err.message : "Could not read this file.");
  } finally {
    clearInterval(heartbeat);
  }
}
