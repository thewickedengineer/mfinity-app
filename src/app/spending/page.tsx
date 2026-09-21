"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Filter, ArrowDownCircle, ArrowUpCircle, StickyNote, Trash2, AlertTriangle, X } from "lucide-react";
import { MonthPicker } from "@/components/month-picker";
import { UploadModal } from "@/components/upload-modal";
import { CategoryIcon } from "@/components/category-icon";
import { formatCurrency } from "@/lib/utils";
import { CATEGORY_CONFIG } from "@/lib/types";
import type { Transaction, TransactionCategory } from "@/lib/types";

function getCurrentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const categories = Object.keys(CATEGORY_CONFIG) as TransactionCategory[];

// ── Confirmation Dialog ──────────────────────────────────────────────────────

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCancel} />
      <div
        className="relative rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6 animate-slide-up"
        style={{ background: "var(--card)", border: "1px solid var(--border)" }}
      >
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: "rgba(239,68,68,0.15)" }}>
            <AlertTriangle className="w-5 h-5" style={{ color: "#ef4444" }} />
          </div>
          <div>
            <h3 className="text-base font-bold" style={{ color: "var(--foreground)" }}>{title}</h3>
            <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>{message}</p>
          </div>
          <button onClick={onCancel} className="ml-auto p-1 hover:opacity-70" style={{ color: "var(--muted)" }}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl text-sm font-medium transition-all hover:opacity-80"
            style={{ background: "var(--muted-bg)", color: "var(--foreground)", border: "1px solid var(--border)" }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90"
            style={{ background: danger ? "#ef4444" : "var(--primary-gradient)" }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Inline category selector ─────────────────────────────────────────────────

function CategoryCell({ transaction, onSave }: { transaction: Transaction; onSave: (id: string, category: TransactionCategory) => void }) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <select
        autoFocus
        defaultValue={transaction.category}
        onBlur={(e) => { setEditing(false); onSave(transaction.id, e.target.value as TransactionCategory); }}
        onChange={(e) => { setEditing(false); onSave(transaction.id, e.target.value as TransactionCategory); }}
        className="text-xs px-2 py-1 rounded-lg focus:outline-none w-full"
        style={{ background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--primary)" }}
      >
        {categories.map((cat) => (
          <option key={cat} value={cat}>{CATEGORY_CONFIG[cat].label}</option>
        ))}
      </select>
    );
  }

  return (
    <button
      onClick={() => setEditing(true)}
      title="Click to edit category"
      className="text-xs font-medium px-2.5 py-1 rounded-lg hover:opacity-80 transition-opacity cursor-pointer text-left w-full"
      style={{ backgroundColor: CATEGORY_CONFIG[transaction.category].color + "20", color: CATEGORY_CONFIG[transaction.category].color }}
    >
      {CATEGORY_CONFIG[transaction.category].label}
    </button>
  );
}

// ── Inline notes editor ──────────────────────────────────────────────────────

function NotesCell({ transaction, onSave }: { transaction: Transaction; onSave: (id: string, notes: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(transaction.notes ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDraft(transaction.notes ?? ""); }, [transaction.notes]);

  if (editing) {
    return (
      <input
        ref={inputRef}
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { setEditing(false); onSave(transaction.id, draft); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { setEditing(false); onSave(transaction.id, draft); }
          if (e.key === "Escape") { setEditing(false); setDraft(transaction.notes ?? ""); }
        }}
        placeholder="Add a note..."
        className="w-full text-xs px-2 py-1 rounded-lg focus:outline-none"
        style={{ background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--primary)" }}
      />
    );
  }

  return (
    <button onClick={() => setEditing(true)} title="Click to add/edit note" className="w-full text-left text-xs flex items-center gap-1.5 group">
      <StickyNote className="w-3 h-3 flex-shrink-0 transition-colors" style={{ color: transaction.notes ? "#f59e0b" : "var(--muted)" }} />
      {transaction.notes
        ? <span className="truncate" style={{ color: "var(--muted)" }}>{transaction.notes}</span>
        : <span className="italic" style={{ color: "var(--muted)" }}>Add note</span>}
    </button>
  );
}

// ── Inline type toggle ───────────────────────────────────────────────────────

function TypeCell({ transaction, onSave }: { transaction: Transaction; onSave: (id: string, type: "credit" | "debit") => void }) {
  const isCredit = transaction.type === "credit";
  return (
    <button
      onClick={() => onSave(transaction.id, isCredit ? "debit" : "credit")}
      title="Click to toggle between Credit and Debit"
      className="text-xs font-semibold px-2 py-0.5 rounded-md transition-all hover:opacity-70 cursor-pointer"
      style={{
        background: isCredit ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)",
        color: isCredit ? "#10b981" : "#ef4444",
      }}
    >
      {isCredit ? "CR" : "DR"}
    </button>
  );
}

// ── Inline amount editor ─────────────────────────────────────────────────────

function AmountCell({ transaction, onSave }: { transaction: Transaction; onSave: (id: string, amount: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(transaction.amount));

  useEffect(() => { setDraft(String(transaction.amount)); }, [transaction.amount]);

  function commit() {
    const parsed = parseFloat(draft);
    setEditing(false);
    if (!isNaN(parsed) && parsed > 0 && parsed !== transaction.amount) {
      onSave(transaction.id, parsed);
    } else {
      setDraft(String(transaction.amount));
    }
  }

  if (editing) {
    return (
      <input
        autoFocus
        type="number"
        min="0.01"
        step="0.01"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") { setEditing(false); setDraft(String(transaction.amount)); }
        }}
        className="w-full text-sm font-bold font-mono text-right px-2 py-0.5 rounded-lg focus:outline-none"
        style={{ background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--primary)", maxWidth: "100px" }}
      />
    );
  }

  return (
    <button
      onClick={() => setEditing(true)}
      title="Click to edit amount"
      className="text-sm font-bold font-mono text-right w-full hover:opacity-70 transition-opacity cursor-pointer"
      style={{ color: transaction.type === "credit" ? "#10b981" : "var(--foreground)" }}
    >
      {transaction.type === "credit" ? "+" : "-"}{formatCurrency(transaction.amount)}
    </button>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function SpendingPage() {
  return (
    <Suspense fallback={<div className="p-8" style={{ color: "var(--muted)" }}>Loading...</div>}>
      <SpendingContent />
    </Suspense>
  );
}

function SpendingContent() {
  const searchParams = useSearchParams();
  const [month, setMonth] = useState(searchParams.get("month") || getCurrentMonth());
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<TransactionCategory | "">((searchParams.get("category") as TransactionCategory) || "");
  const [showUpload, setShowUpload] = useState(searchParams.get("upload") === "true");

  // Confirmation dialog state
  const [confirm, setConfirm] = useState<{
    type: "delete" | "clear";
    txId?: string;
    accountName?: string;
  } | null>(null);

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    setTransactions([]);
    setTotal(0);
    const params = new URLSearchParams({ month, limit: "500" });
    if (categoryFilter) params.set("category", categoryFilter);
    try {
      const res = await fetch(`/api/transactions?${params}`);
      const data = await res.json();
      setTransactions(data.transactions ?? []);
      setTotal(data.total ?? 0);
    } catch (err) {
      console.error("Failed to fetch transactions:", err);
    }
    setLoading(false);
  }, [month, categoryFilter]);

  useEffect(() => { fetchTransactions(); }, [fetchTransactions]);

  async function handleCategoryChange(id: string, category: TransactionCategory) {
    setTransactions((prev) => prev.map((t) => (t.id === id ? { ...t, category } : t)));
    await fetch(`/api/transactions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category }),
    });
  }

  async function handleNotesSave(id: string, notes: string) {
    setTransactions((prev) => prev.map((t) => (t.id === id ? { ...t, notes: notes || undefined } : t)));
    await fetch(`/api/transactions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
  }

  async function handleTypeSave(id: string, type: "credit" | "debit") {
    setTransactions((prev) => prev.map((t) => (t.id === id ? { ...t, type } : t)));
    await fetch(`/api/transactions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
  }

  async function handleAmountSave(id: string, amount: number) {
    setTransactions((prev) => prev.map((t) => (t.id === id ? { ...t, amount } : t)));
    await fetch(`/api/transactions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount }),
    });
  }

  async function handleRecurringToggle(id: string, isRecurring: boolean) {
    setTransactions((prev) => prev.map((t) => {
      if (t.id === id) return { ...t, isRecurring };
      // Propagate optimistically: if marking as recurring, flag matching transactions too
      if (isRecurring) {
        const target = prev.find((x) => x.id === id);
        if (target && t.description === target.description && t.amount === target.amount) {
          return { ...t, isRecurring: true };
        }
      }
      return t;
    }));
    await fetch(`/api/transactions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRecurring }),
    });
  }

  async function handleDeleteConfirmed() {
    if (confirm?.type !== "delete" || !confirm.txId) return;
    const id = confirm.txId;
    setConfirm(null);
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    await fetch(`/api/transactions/${id}`, { method: "DELETE" });
  }

  async function handleClearConfirmed() {
    if (confirm?.type !== "clear" || !confirm.accountName) return;
    const accountName = confirm.accountName;
    setConfirm(null);
    await fetch(`/api/transactions?accountName=${encodeURIComponent(accountName)}&month=${month}`, { method: "DELETE" });
    fetchTransactions();
  }

  // Unique account names in current filtered view
  const accountNames = [...new Set(transactions.map((t) => t.accountName))].sort();

  const filtered = search
    ? transactions.filter(
        (t) =>
          t.description.toLowerCase().includes(search.toLowerCase()) ||
          (t.notes ?? "").toLowerCase().includes(search.toLowerCase())
      )
    : transactions;

  const totalDebit = filtered.filter((t) => t.type === "debit").reduce((s, t) => s + t.amount, 0);
  const totalCredit = filtered.filter((t) => t.type === "credit").reduce((s, t) => s + t.amount, 0);

  const inputStyle = { background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)" };

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto">
      {/* Confirmation dialog */}
      {confirm?.type === "delete" && (
        <ConfirmDialog
          title="Delete transaction?"
          message="This transaction will be permanently removed. This action cannot be undone."
          confirmLabel="Delete"
          danger
          onConfirm={handleDeleteConfirmed}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm?.type === "clear" && (
        <ConfirmDialog
          title={`Clear "${confirm.accountName}"?`}
          message={`All transactions for this account in ${month} will be permanently deleted. This cannot be undone.`}
          confirmLabel="Clear all"
          danger
          onConfirm={handleClearConfirmed}
          onCancel={() => setConfirm(null)}
        />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-8">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: "var(--foreground)" }}>Transactions</h1>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>{total} transactions found</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Clear account dropdown */}
          {accountNames.length > 0 && (
            <div className="relative">
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    setConfirm({ type: "clear", accountName: e.target.value });
                    e.target.value = "";
                  }
                }}
                className="pl-3 pr-8 py-2.5 rounded-xl text-sm font-medium appearance-none cursor-pointer focus:outline-none"
                style={{ background: "rgba(239,68,68,0.1)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.3)" }}
                title="Clear all transactions for an account this month"
              >
                <option value="" disabled>Clear account…</option>
                {accountNames.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          )}
          <MonthPicker month={month} onChange={setMonth} />
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {[
          { label: "Total Debits", amount: totalDebit, color: "#ef4444", Icon: ArrowDownCircle },
          { label: "Total Credits", amount: totalCredit, color: "#10b981", Icon: ArrowUpCircle },
          {
            label: "Net Flow",
            amount: totalCredit - totalDebit,
            color: totalCredit - totalDebit >= 0 ? "#10b981" : "#ef4444",
            Icon: totalCredit - totalDebit >= 0 ? ArrowUpCircle : ArrowDownCircle,
          },
        ].map(({ label, amount, color, Icon }) => (
          <div key={label} className="rounded-2xl p-5 flex items-center gap-4"
            style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
            <div className="w-11 h-11 rounded-xl flex items-center justify-center"
              style={{ background: color + "22" }}>
              <Icon className="w-5 h-5" style={{ color }} />
            </div>
            <div>
              <p className="text-xs font-medium" style={{ color: "var(--muted)" }}>{label}</p>
              <p className="text-lg font-bold font-mono" style={{ color: label === "Net Flow" ? color : "var(--foreground)" }}>
                {formatCurrency(amount)}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-6">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--muted)" }} />
          <input
            type="text"
            placeholder="Search transactions or notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 rounded-xl text-sm focus:outline-none transition-all"
            style={inputStyle}
            onFocus={(e) => (e.currentTarget.style.borderColor = "var(--primary)")}
            onBlur={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
          />
        </div>
        <div className="relative">
          <Filter className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--muted)" }} />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as TransactionCategory | "")}
            className="pl-9 pr-8 py-3 rounded-xl text-sm focus:outline-none appearance-none cursor-pointer"
            style={inputStyle}
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>{CATEGORY_CONFIG[cat].label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Transaction List */}
      <div className="rounded-2xl overflow-hidden" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <div key={i} className="skeleton h-14 w-full" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm" style={{ color: "var(--muted)" }}>No transactions found</p>
          </div>
        ) : (
          <div>
            {/* ── Desktop table (md and above) ── */}
            <div className="hidden md:block">
              <div
                className="grid grid-cols-12 gap-3 px-6 py-3 text-xs font-semibold uppercase tracking-wider"
                style={{ background: "var(--muted-bg)", color: "var(--muted)", borderBottom: "1px solid var(--border)" }}
              >
                <div className="col-span-1">Date</div>
                <div className="col-span-3">Description</div>
                <div className="col-span-2">Category</div>
                <div className="col-span-1">Type</div>
                <div className="col-span-1">Account</div>
                <div className="col-span-1">Notes</div>
                <div className="col-span-2 text-right">Amount</div>
                <div className="col-span-1 text-center" title="Recurring">R / Del</div>
              </div>

              {filtered.map((t, idx) => (
                <div
                  key={t.id}
                  className="grid grid-cols-12 gap-3 px-6 py-3.5 items-center animate-fade-in transition-colors"
                  style={{
                    animationDelay: `${Math.min(idx * 20, 200)}ms`,
                    borderBottom: "1px solid var(--border)",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "var(--muted-bg)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <div className="col-span-1 text-xs font-mono whitespace-nowrap" style={{ color: "var(--muted)" }}>
                    {new Date(t.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </div>
                  <div className="col-span-3 flex items-center gap-2 min-w-0">
                    <CategoryIcon category={t.category} size="sm" />
                    <span className="text-sm font-medium truncate" style={{ color: "var(--foreground)" }}>{t.description}</span>
                  </div>
                  <div className="col-span-2">
                    <CategoryCell transaction={t} onSave={handleCategoryChange} />
                  </div>
                  <div className="col-span-1">
                    <TypeCell transaction={t} onSave={handleTypeSave} />
                  </div>
                  <div className="col-span-1 text-xs truncate" style={{ color: "var(--muted)" }}>{t.accountName}</div>
                  <div className="col-span-1">
                    <NotesCell transaction={t} onSave={handleNotesSave} />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <AmountCell transaction={t} onSave={handleAmountSave} />
                  </div>
                  <div className="col-span-1 flex justify-end items-center gap-1">
                    <button
                      onClick={() => handleRecurringToggle(t.id, !t.isRecurring)}
                      title={t.isRecurring ? "Recurring — click to unmark" : "Mark as recurring"}
                      className="text-xs font-bold w-6 h-6 rounded-md flex items-center justify-center transition-all"
                      style={{
                        background: t.isRecurring ? "rgba(99,102,241,0.15)" : "transparent",
                        color: t.isRecurring ? "#6366f1" : "var(--muted)",
                        border: `1px solid ${t.isRecurring ? "#6366f1" : "transparent"}`,
                      }}
                      onMouseEnter={(e) => { if (!t.isRecurring) e.currentTarget.style.borderColor = "var(--border)"; }}
                      onMouseLeave={(e) => { if (!t.isRecurring) e.currentTarget.style.borderColor = "transparent"; }}
                    >
                      R
                    </button>
                    <button
                      onClick={() => setConfirm({ type: "delete", txId: t.id })}
                      title="Delete this transaction"
                      className="p-1.5 rounded-lg transition-all"
                      style={{ color: "#ef4444" }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(239,68,68,0.1)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* ── Mobile cards (below md) ── */}
            <div className="md:hidden divide-y" style={{ borderColor: "var(--border)" }}>
              {filtered.map((t, idx) => (
                <div
                  key={t.id}
                  className="px-4 py-3.5 animate-fade-in"
                  style={{ animationDelay: `${Math.min(idx * 20, 200)}ms` }}
                >
                  <div className="flex items-start gap-3">
                    <CategoryIcon category={t.category} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium truncate" style={{ color: "var(--foreground)" }}>
                          {t.description}
                        </p>
                        <div className="flex-shrink-0">
                          <AmountCell transaction={t} onSave={handleAmountSave} />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                          {new Date(t.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                        </span>
                        <span className="text-xs" style={{ color: "var(--muted)" }}>·</span>
                        <div className="flex-shrink-0">
                          <CategoryCell transaction={t} onSave={handleCategoryChange} />
                        </div>
                        <div className="flex-shrink-0">
                          <TypeCell transaction={t} onSave={handleTypeSave} />
                        </div>
                        <button
                          onClick={() => handleRecurringToggle(t.id, !t.isRecurring)}
                          title={t.isRecurring ? "Recurring — click to unmark" : "Mark as recurring"}
                          className="text-xs font-bold w-5 h-5 rounded flex-shrink-0 flex items-center justify-center transition-all"
                          style={{
                            background: t.isRecurring ? "rgba(99,102,241,0.15)" : "transparent",
                            color: t.isRecurring ? "#6366f1" : "var(--muted)",
                            border: `1px solid ${t.isRecurring ? "#6366f1" : "var(--border)"}`,
                          }}
                        >
                          R
                        </button>
                        <span className="text-xs truncate" style={{ color: "var(--muted)" }}>{t.accountName}</span>
                      </div>
                      <div className="flex items-center justify-between mt-1.5">
                        <div className="flex-1 min-w-0">
                          <NotesCell transaction={t} onSave={handleNotesSave} />
                        </div>
                        <button
                          onClick={() => setConfirm({ type: "delete", txId: t.id })}
                          title="Delete"
                          className="p-1.5 rounded-lg ml-2 flex-shrink-0"
                          style={{ color: "#ef4444" }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(239,68,68,0.1)")}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <UploadModal open={showUpload} onClose={() => setShowUpload(false)} onSuccess={fetchTransactions} />
    </div>
  );
}
