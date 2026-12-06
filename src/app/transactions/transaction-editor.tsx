"use client";

import { useState } from "react";
import { X, Trash2, Repeat2 } from "lucide-react";
import type { Transaction, TransactionCategory } from "@/lib/types";
import { CATEGORY_CONFIG } from "@/lib/types";
import { Eyebrow } from "@/components/ui/card";
import { Button } from "@/components/ui/bits";
import { CategoryChip } from "@/components/ui/icon-chip";

const CATEGORIES = Object.keys(CATEGORY_CONFIG) as TransactionCategory[];

/**
 * Row editor for a saved transaction — category, amount, direction, note,
 * the recurring flag, and delete. Marking recurring propagates to every
 * matching transaction (see setTransactionRecurring in store.ts).
 */
export function TransactionEditor({
  tx,
  onClose,
  onSaved,
  onDeleted,
}: {
  tx: Transaction;
  onClose: () => void;
  onSaved: (next: Transaction) => void;
  onDeleted: (id: string) => void;
}) {
  const [category, setCategory] = useState<TransactionCategory>(tx.category);
  const [amount, setAmount] = useState(String(tx.amount));
  const [type, setType] = useState(tx.type);
  const [notes, setNotes] = useState(tx.notes ?? "");
  const [isRecurring, setIsRecurring] = useState(tx.isRecurring ?? false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) { setError("Amount must be a positive number."); return; }

    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, amount: parsed, type, notes, isRecurring }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Could not save");
        return;
      }
      onSaved({
        ...tx,
        category,
        amount: parsed,
        type,
        notes: notes.trim() || undefined,
        isRecurring,
        // An explicit edit is a human decision — it clears the review flag.
        needsReview: false,
      });
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, { method: "DELETE" });
      if (!res.ok) { setError("Could not delete"); return; }
      onDeleted(tx.id);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="mf-rise relative w-full max-w-md rounded-xl p-5"
        style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
      >
        <div className="flex items-start gap-2.5">
          <CategoryChip category={category} size={30} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
              {tx.description}
            </div>
            <div className="mf-num text-[11px]" style={{ color: "var(--ink3)" }}>
              {tx.date.slice(0, 10)} · {tx.accountName}
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1" style={{ color: "var(--ink2)" }}>
            <X style={{ width: 15, height: 15 }} />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <Eyebrow>Category</Eyebrow>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TransactionCategory)}
              className="rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
              style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
            >
              {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_CONFIG[c].label}</option>)}
            </select>
          </label>

          <div className="flex gap-3">
            <label className="flex flex-1 flex-col gap-1">
              <Eyebrow>Amount</Eyebrow>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mf-num rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
                style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <Eyebrow>Direction</Eyebrow>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as "credit" | "debit")}
                className="rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
                style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
              >
                <option value="debit">Money out</option>
                <option value="credit">Money in</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <Eyebrow>Note</Eyebrow>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional"
              className="rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
              style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
            />
          </label>

          <button
            onClick={() => setIsRecurring((r) => !r)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left"
            style={{
              background: isRecurring ? "#6366f122" : "var(--panel2)",
              border: `1px solid ${isRecurring ? "#6366f1" : "var(--line)"}`,
            }}
          >
            <Repeat2 style={{ width: 14, height: 14, color: isRecurring ? "#6366f1" : "var(--ink3)" }} />
            <span className="text-[12px]" style={{ color: isRecurring ? "#6366f1" : "var(--ink2)" }}>
              {isRecurring ? "Marked as recurring" : "Mark as recurring"}
            </span>
          </button>
          {isRecurring && !tx.isRecurring && (
            <p className="text-[10.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
              This also marks every other transaction with the same description and amount.
            </p>
          )}
        </div>

        {error && <p className="mt-3 text-[11.5px]" style={{ color: "var(--bad)" }}>{error}</p>}

        <div className="mt-5 flex items-center gap-2">
          {confirmDelete ? (
            <>
              <span className="text-[11.5px]" style={{ color: "var(--bad)" }}>Delete this transaction?</span>
              <Button size="sm" variant="danger" onClick={remove} disabled={busy}>Yes, delete</Button>
              <Button size="sm" onClick={() => setConfirmDelete(false)}>No</Button>
            </>
          ) : (
            <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)} disabled={busy}>
              <Trash2 style={{ width: 12, height: 12 }} /> Delete
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={save} disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
