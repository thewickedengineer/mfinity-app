"use client";

import { useState, useRef, useEffect } from "react";
import {
  X, Upload, FileSpreadsheet, FileText, Archive,
  CheckCircle2, Loader2, Trash2, ChevronLeft,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { Landmark, CreditCard as CreditCardIcon } from "lucide-react";
import { CATEGORY_CONFIG } from "@/lib/types";
import type { AccountType, Transaction, TransactionCategory } from "@/lib/types";

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type Step = "form" | "parsing" | "review" | "saving" | "success";

const accountTypes: { value: AccountType; label: string }[] = [
  { value: "chequing",    label: "Chequing Account" },
  { value: "savings",     label: "Savings Account" },
  { value: "credit_card", label: "Credit Card" },
  { value: "investment",  label: "Investment Account" },
];

const categories = Object.keys(CATEGORY_CONFIG) as TransactionCategory[];

function fileIcon(name: string) {
  if (name.endsWith(".zip")) return Archive;
  if (name.endsWith(".pdf")) return FileText;
  return FileSpreadsheet;
}

// ── Review table row state ────────────────────────────────────────────────────

interface ReviewRow extends Transaction {
  selected: boolean;
  isRecurring: boolean;
}

export function UploadModal({ open, onClose, onSuccess }: UploadModalProps) {
  // ── Shared state ──
  const [step, setStep] = useState<Step>("form");
  const [files, setFiles] = useState<File[]>([]);
  const [accountType, setAccountType] = useState<AccountType>("chequing");
  const [accountName, setAccountName] = useState("");
  const [existingNames, setExistingNames] = useState<string[]>([]);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // ── Review state ──
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [statementSummary, setStatementSummary] = useState<{ previousBalance?: number; closingBalance?: number; statementEndDate?: string }>({});

  // ── Success state ──
  const [successInfo, setSuccessInfo] = useState<{ inserted: number; skipped: number } | null>(null);

  const [existingAccounts, setExistingAccounts] = useState<{ name: string; type: string; balance: number }[]>([]);

  useEffect(() => {
    if (!open) return;
    fetch("/api/accounts")
      .then((r) => r.json())
      .then((data: { accounts?: { name: string; type: string; balance: number }[] }) => {
        const accounts = data.accounts ?? [];
        setExistingNames([...new Set(accounts.map((a) => a.name))].sort());
        setExistingAccounts(accounts);
      })
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  // ── Helpers ──

  function reset() {
    setStep("form");
    setFiles([]);
    setAccountType("chequing");
    setAccountName("");
    setError("");
    setRows([]);
    setStatementSummary({});
    setExistingAccounts([]);
    setSuccessInfo(null);
  }

  function handleClose() { reset(); onClose(); }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name));
      return [...prev, ...picked.filter((f) => !existing.has(f.name))];
    });
    e.target.value = "";
  }

  // ── Step 1 → 2: parse ──

  async function handleParse() {
    if (files.length === 0 || !accountName.trim()) return;
    setError("");

    // Investment accounts don't need a review step — save directly.
    if (accountType === "investment") {
      setStep("saving");
      const formData = new FormData();
      formData.append("accountType", accountType);
      formData.append("accountName", accountName.trim());
      for (const file of files) formData.append("files", file);
      try {
        const res = await fetch("/api/upload", { method: "POST", body: formData });
        const data = await res.json();
        if (!res.ok) { setError(data.error || "Upload failed"); setStep("form"); return; }
        setSuccessInfo({ inserted: data.transactionCount, skipped: data.skippedCount ?? 0 });
        setStep("success");
        setTimeout(() => { handleClose(); onSuccess(); }, 1800);
      } catch {
        setError("Network error. Please try again.");
        setStep("form");
      }
      return;
    }

    setStep("parsing");
    const formData = new FormData();
    formData.append("accountType", accountType);
    formData.append("accountName", accountName.trim());
    for (const file of files) formData.append("files", file);

    try {
      const res = await fetch("/api/upload/parse", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Failed to extract transactions"); setStep("form"); return; }

      const reviewRows: ReviewRow[] = (data.transactions as Transaction[]).map((t) => ({
        ...t,
        selected: true,
        isRecurring: t.isRecurring ?? false,
      }));
      setRows(reviewRows);
      setStatementSummary({
        previousBalance: typeof data.previousBalance === "number" ? data.previousBalance : undefined,
        closingBalance: typeof data.closingBalance === "number" && data.closingBalance >= 0 ? data.closingBalance : undefined,
        statementEndDate: typeof data.statementEndDate === "string" ? data.statementEndDate : undefined,
      });
      setStep("review");
    } catch {
      setError("Network error. Please try again.");
      setStep("form");
    }
  }

  // ── Step 2 → 3: confirm ──

  async function handleConfirm() {
    const selected = rows.filter((r) => r.selected);
    if (selected.length === 0) return;
    setStep("saving");

    // Strip the `selected` field before sending
    const transactions: Transaction[] = selected.map(({ selected: _, ...t }) => t);

    try {
      const res = await fetch("/api/upload/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transactions,
          accountName: accountName.trim(),
          accountType,
          previousBalance: statementSummary.previousBalance,
          closingBalance: statementSummary.closingBalance,
          statementEndDate: statementSummary.statementEndDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Failed to save transactions"); setStep("review"); return; }
      setSuccessInfo({ inserted: data.inserted, skipped: data.skipped });
      setStep("success");
      setTimeout(() => { handleClose(); onSuccess(); }, 1800);
    } catch {
      setError("Network error. Please try again.");
      setStep("review");
    }
  }

  // ── Review row helpers ──

  const allSelected = rows.length > 0 && rows.every((r) => r.selected);
  const someSelected = rows.some((r) => r.selected);
  const selectedCount = rows.filter((r) => r.selected).length;

  function toggleAll() {
    setRows((prev) => prev.map((r) => ({ ...r, selected: !allSelected })));
  }

  function toggleRow(id: string) {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, selected: !r.selected } : r));
  }

  function updateRowAmount(id: string, value: string) {
    const parsed = parseFloat(value);
    if (!isNaN(parsed) && parsed > 0) {
      setRows((prev) => prev.map((r) => r.id === id ? { ...r, amount: parsed } : r));
    }
  }

  function updateRowCategory(id: string, category: TransactionCategory) {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, category } : r));
  }

  function toggleRowType(id: string) {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, type: r.type === "credit" ? "debit" : "credit" } : r));
  }

  function toggleRowRecurring(id: string) {
    setRows((prev) => prev.map((r) => r.id === id ? { ...r, isRecurring: !r.isRecurring } : r));
  }

  // ── Sizing: wide for review, normal otherwise ──
  const isReview = step === "review";
  const maxW = isReview ? "max-w-5xl" : "max-w-lg";

  const totalSize = files.reduce((s, f) => s + f.size, 0);
  const datalistId = "account-name-list";
  const inputStyle = {
    background: "var(--muted-bg)",
    color: "var(--foreground)",
    border: "1px solid var(--border)",
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={step === "review" ? undefined : handleClose} />

      <div
        className={`relative rounded-2xl shadow-2xl w-full ${maxW} mx-4 animate-slide-up flex flex-col transition-all`}
        style={{
          background: "var(--card)",
          border: "1px solid var(--border)",
          maxHeight: isReview ? "92vh" : "90vh",
        }}
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between p-6 flex-shrink-0" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="flex items-center gap-3">
            {step === "review" && (
              <button onClick={() => setStep("form")} className="p-1.5 rounded-lg hover:opacity-70" style={{ color: "var(--muted)" }}>
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="text-lg font-bold" style={{ color: "var(--foreground)" }}>
              {step === "review" ? `Review Transactions — ${accountName}` : "Upload Bank Statements"}
            </h2>
          </div>
          <button onClick={handleClose} className="p-2 rounded-xl hover:opacity-70" style={{ color: "var(--muted)" }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Body ── */}
        <div className="overflow-y-auto flex-1">

          {/* SUCCESS */}
          {step === "success" && successInfo && (
            <div className="flex flex-col items-center py-12 gap-3 animate-fade-in px-6">
              <CheckCircle2 className="w-16 h-16" style={{ color: "var(--accent)" }} />
              <p className="text-lg font-semibold" style={{ color: "var(--foreground)" }}>Saved Successfully!</p>
              <p className="text-sm text-center" style={{ color: "var(--muted)" }}>
                {successInfo.inserted} {accountType === "investment" ? "holdings" : "transactions"} imported
                {successInfo.skipped > 0 && `, ${successInfo.skipped} duplicate${successInfo.skipped !== 1 ? "s" : ""} skipped`}
              </p>
            </div>
          )}

          {/* PARSING / SAVING spinner */}
          {(step === "parsing" || step === "saving") && (
            <div className="flex flex-col items-center py-14 gap-4 px-6">
              <Loader2 className="w-10 h-10 animate-spin" style={{ color: "var(--primary)" }} />
              <p className="text-sm font-medium" style={{ color: "var(--muted)" }}>
                {step === "parsing" ? "Extracting transactions from your statement…" : "Saving selected transactions…"}
              </p>
            </div>
          )}

          {/* FORM */}
          {step === "form" && (
            <div className="p-6 space-y-5">
              {/* Drop zone */}
              <div
                className="border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all"
                style={{ borderColor: "var(--border)" }}
                onClick={() => inputRef.current?.click()}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--primary)")}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
              >
                <input ref={inputRef} type="file" accept=".pdf,.xlsx,.xls,.csv,.zip"
                  multiple className="hidden" onChange={handleFileChange} />
                <Upload className="w-8 h-8 mx-auto mb-2" style={{ color: "var(--muted)" }} />
                <p className="text-sm font-medium" style={{ color: "var(--foreground)" }}>Click to add files</p>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>PDF, Excel, CSV, or ZIP — multiple files allowed</p>
              </div>

              {/* File list */}
              {files.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                    {files.length} file{files.length > 1 ? "s" : ""} selected
                    {totalSize > 0 && ` · ${(totalSize / 1024).toFixed(0)} KB`}
                  </p>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {files.map((file) => {
                      const Icon = fileIcon(file.name.toLowerCase());
                      return (
                        <div key={file.name} className="flex items-center gap-3 px-3 py-2 rounded-xl" style={{ background: "var(--muted-bg)" }}>
                          <Icon className="w-4 h-4 flex-shrink-0" style={{ color: "var(--primary)" }} />
                          <span className="text-xs font-medium flex-1 truncate" style={{ color: "var(--foreground)" }}>{file.name}</span>
                          <span className="text-xs flex-shrink-0" style={{ color: "var(--muted)" }}>{(file.size / 1024).toFixed(0)} KB</span>
                          <button onClick={() => setFiles((p) => p.filter((f) => f.name !== file.name))} className="p-1 flex-shrink-0 hover:opacity-70" style={{ color: "var(--muted)" }}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Account type */}
              <div>
                <label className="text-sm font-medium mb-2 block" style={{ color: "var(--foreground)" }}>Account Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {accountTypes.map((at) => (
                    <button key={at.value} onClick={() => setAccountType(at.value)}
                      className="px-4 py-2.5 rounded-xl text-sm font-medium transition-all"
                      style={accountType === at.value
                        ? { border: "1px solid var(--primary)", background: "rgba(16,185,129,0.1)", color: "var(--primary)" }
                        : { border: "1px solid var(--border)", color: "var(--muted)" }}>
                      {at.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Account name */}
              <div>
                <label className="text-sm font-medium mb-2 block" style={{ color: "var(--foreground)" }}>
                  Account Name
                  {existingNames.length > 0 && (
                    <span className="ml-2 text-xs font-normal" style={{ color: "var(--muted)" }}>— pick existing or type a new one</span>
                  )}
                </label>
                <datalist id={datalistId}>
                  {existingNames.map((n) => <option key={n} value={n} />)}
                </datalist>
                <input type="text" list={datalistId} placeholder="e.g., RBC Chequing, TD Savings"
                  value={accountName} onChange={(e) => setAccountName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl text-sm focus:outline-none transition-all"
                  style={inputStyle}
                  onFocus={(e) => (e.currentTarget.style.borderColor = "var(--primary)")}
                  onBlur={(e) => (e.currentTarget.style.borderColor = "var(--border)")} />
                {existingNames.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {existingNames.map((n) => (
                      <button key={n} type="button" onClick={() => setAccountName(n)}
                        className="text-xs px-2.5 py-1 rounded-lg transition-all"
                        style={accountName === n
                          ? { background: "rgba(16,185,129,0.15)", color: "var(--primary)", border: "1px solid var(--primary)" }
                          : { background: "var(--muted-bg)", color: "var(--muted)", border: "1px solid var(--border)" }}>
                        {n}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <p className="text-sm px-4 py-3 rounded-xl"
                  style={{ color: "#ef4444", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)" }}>
                  {error}
                </p>
              )}

              <button onClick={handleParse}
                disabled={files.length === 0 || !accountName.trim()}
                className="w-full py-3.5 rounded-xl text-sm font-semibold text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 flex items-center justify-center gap-2"
                style={{ background: "var(--primary-gradient)" }}>
                <Upload className="w-4 h-4" />
                {accountType === "investment" ? "Upload & Save" : `Extract Transactions`}
              </button>
            </div>
          )}

          {/* REVIEW */}
          {step === "review" && (
            <div className="flex flex-col">
              {/* Outstanding balance banner — credit card */}
              {accountType === "credit_card" && (() => {
                const selectedDebits  = rows.filter((r) => r.selected && r.type === "debit").reduce((s, r) => s + r.amount, 0);
                const selectedCredits = rows.filter((r) => r.selected && r.type === "credit").reduce((s, r) => s + r.amount, 0);
                const previousOutstanding = statementSummary.previousBalance ?? 0;
                const newOutstanding = previousOutstanding + selectedDebits - selectedCredits;
                const latestDate = rows.filter((r) => r.selected).map((r) => r.date).sort().at(-1);
                return (
                  <div
                    className="flex flex-col gap-1.5 px-6 py-3 flex-shrink-0"
                    style={{ background: "rgba(239,68,68,0.08)", borderBottom: "1px solid var(--border)" }}
                  >
                    <div className="flex items-center gap-3">
                      <CreditCardIcon className="w-4 h-4 flex-shrink-0" style={{ color: "#ef4444" }} />
                      <span className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>
                        New outstanding:{" "}
                        <span className="font-bold font-mono" style={{ color: "#ef4444" }}>
                          {formatCurrency(newOutstanding)}
                        </span>
                        {latestDate && (
                          <span className="ml-2 text-xs font-normal" style={{ color: "var(--muted)" }}>
                            as of {new Date(latestDate + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 pl-7 text-xs flex-wrap" style={{ color: "var(--muted)" }}>
                      <label className="flex items-center gap-1.5">
                        Previous:
                        <input
                          type="number"
                          step="0.01"
                          value={statementSummary.previousBalance ?? 0}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setStatementSummary((prev) => ({ ...prev, previousBalance: isNaN(val) ? 0 : val }));
                          }}
                          className="font-mono text-xs px-1.5 py-0.5 rounded-md focus:outline-none w-24"
                          style={{ background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)" }}
                          onFocus={(e) => (e.currentTarget.style.borderColor = "var(--primary)")}
                          onBlur={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
                        />
                      </label>
                      <span>+ Spends: <span className="font-mono">{formatCurrency(selectedDebits)}</span></span>
                      <span>− Payments: <span className="font-mono">{formatCurrency(selectedCredits)}</span></span>
                    </div>
                  </div>
                );
              })()}

              {/* Closing balance banner — chequing/savings only */}
              {(accountType === "chequing" || accountType === "savings") && (
                <div
                  className="flex items-center gap-3 px-6 py-3 flex-shrink-0"
                  style={{
                    background: statementSummary.closingBalance !== undefined
                      ? "rgba(16,185,129,0.08)"
                      : "rgba(245,158,11,0.08)",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <Landmark
                    className="w-4 h-4 flex-shrink-0"
                    style={{ color: statementSummary.closingBalance !== undefined ? "#10b981" : "#f59e0b" }}
                  />
                  {statementSummary.closingBalance !== undefined ? (
                    <span className="text-sm" style={{ color: "var(--foreground)" }}>
                      Statement closing balance:{" "}
                      <span className="font-bold font-mono" style={{ color: "#10b981" }}>
                        {formatCurrency(statementSummary.closingBalance)}
                      </span>
                      {statementSummary.statementEndDate && (
                        <span className="ml-2 text-xs" style={{ color: "var(--muted)" }}>
                          as of {new Date(statementSummary.statementEndDate + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                        </span>
                      )}
                      <span className="ml-2 text-xs" style={{ color: "var(--muted)" }}>
                        — will be saved as account balance
                      </span>
                    </span>
                  ) : (
                    <span className="text-sm" style={{ color: "#f59e0b" }}>
                      Closing balance not found in statement — balance will be computed from transactions
                    </span>
                  )}
                </div>
              )}

              {/* Summary bar */}
              <div className="flex items-center justify-between px-6 py-3 flex-shrink-0"
                style={{ background: "var(--muted-bg)", borderBottom: "1px solid var(--border)" }}>
                <div className="flex items-center gap-3">
                  <input type="checkbox" checked={allSelected} ref={(el) => { if (el) el.indeterminate = !allSelected && someSelected; }}
                    onChange={toggleAll}
                    className="w-4 h-4 rounded cursor-pointer accent-emerald-500" />
                  <span className="text-sm font-medium" style={{ color: "var(--foreground)" }}>
                    {selectedCount} of {rows.length} selected
                  </span>
                </div>
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Edit amount or category before confirming
                </span>
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-y-auto" style={{ maxHeight: "calc(92vh - 220px)" }}>
                {/* Table header */}
                <div className="grid gap-2 px-6 py-2.5 text-xs font-semibold uppercase tracking-wider sticky top-0"
                  style={{ background: "var(--card)", borderBottom: "1px solid var(--border)", color: "var(--muted)", gridTemplateColumns: "2rem 5rem 1fr 9rem 2.5rem 2rem 7rem" }}>
                  <div />
                  <div>Date</div>
                  <div>Description</div>
                  <div>Category</div>
                  <div>Type</div>
                  <div title="Recurring">R</div>
                  <div className="text-right">Amount</div>
                </div>

                {rows.map((row) => (
                  <div
                    key={row.id}
                    className="grid gap-2 px-6 py-2.5 items-center transition-colors"
                    style={{
                      gridTemplateColumns: "2rem 5rem 1fr 9rem 2.5rem 2rem 7rem",
                      borderBottom: "1px solid var(--border)",
                      opacity: row.selected ? 1 : 0.4,
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--muted-bg)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <input type="checkbox" checked={row.selected} onChange={() => toggleRow(row.id)}
                      className="w-4 h-4 rounded cursor-pointer accent-emerald-500" />

                    <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                      {new Date(row.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>

                    <span className="text-sm truncate" style={{ color: "var(--foreground)" }}>{row.description}</span>

                    <select
                      value={row.category}
                      onChange={(e) => updateRowCategory(row.id, e.target.value as TransactionCategory)}
                      className="text-xs px-2 py-1.5 rounded-lg focus:outline-none w-full"
                      style={{ background: "var(--muted-bg)", color: "var(--foreground)", border: "1px solid var(--border)" }}
                    >
                      {categories.map((c) => (
                        <option key={c} value={c}>{CATEGORY_CONFIG[c].label}</option>
                      ))}
                    </select>

                    <button
                      onClick={() => toggleRowType(row.id)}
                      title="Click to toggle Credit / Debit"
                      className="text-xs font-semibold px-1.5 py-0.5 rounded-md text-center transition-all hover:opacity-70 cursor-pointer"
                      style={{
                        background: row.type === "credit" ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)",
                        color: row.type === "credit" ? "#10b981" : "#ef4444",
                      }}
                    >
                      {row.type === "credit" ? "CR" : "DR"}
                    </button>

                    <button
                      onClick={() => toggleRowRecurring(row.id)}
                      title={row.isRecurring ? "Recurring — click to unmark" : "Mark as recurring"}
                      className="text-xs font-bold w-6 h-6 rounded-md flex items-center justify-center transition-all"
                      style={{
                        background: row.isRecurring ? "rgba(99,102,241,0.15)" : "transparent",
                        color: row.isRecurring ? "#6366f1" : "var(--muted)",
                        border: `1px solid ${row.isRecurring ? "#6366f1" : "var(--border)"}`,
                      }}
                    >
                      R
                    </button>

                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={row.amount}
                      onChange={(e) => updateRowAmount(row.id, e.target.value)}
                      className="text-sm font-mono text-right px-2 py-1.5 rounded-lg focus:outline-none w-full"
                      style={{ background: "var(--muted-bg)", color: "var(--foreground)", border: "1px solid var(--border)" }}
                    />
                  </div>
                ))}
              </div>

              {/* Mobile cards */}
              <div className="md:hidden overflow-y-auto divide-y" style={{ maxHeight: "calc(92vh - 220px)", borderColor: "var(--border)" }}>
                {rows.map((row) => (
                  <div
                    key={row.id}
                    className="px-4 py-3 flex gap-3 items-start"
                    style={{ opacity: row.selected ? 1 : 0.4 }}
                  >
                    <input type="checkbox" checked={row.selected} onChange={() => toggleRow(row.id)}
                      className="mt-1 w-4 h-4 rounded cursor-pointer accent-emerald-500 flex-shrink-0" />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium truncate" style={{ color: "var(--foreground)" }}>{row.description}</p>
                        <span className="text-xs font-mono flex-shrink-0" style={{ color: "var(--muted)" }}>
                          {new Date(row.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={row.category}
                          onChange={(e) => updateRowCategory(row.id, e.target.value as TransactionCategory)}
                          className="text-xs px-2 py-1 rounded-lg focus:outline-none flex-1"
                          style={{ background: "var(--muted-bg)", color: "var(--foreground)", border: "1px solid var(--border)" }}
                        >
                          {categories.map((c) => (
                            <option key={c} value={c}>{CATEGORY_CONFIG[c].label}</option>
                          ))}
                        </select>
                        <button
                          onClick={() => toggleRowType(row.id)}
                          title="Click to toggle Credit / Debit"
                          className="text-xs font-semibold px-1.5 py-0.5 rounded-md flex-shrink-0 transition-all hover:opacity-70 cursor-pointer"
                          style={{
                            background: row.type === "credit" ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)",
                            color: row.type === "credit" ? "#10b981" : "#ef4444",
                          }}
                        >
                          {row.type === "credit" ? "CR" : "DR"}
                        </button>
                        <button
                          onClick={() => toggleRowRecurring(row.id)}
                          title={row.isRecurring ? "Recurring — click to unmark" : "Mark as recurring"}
                          className="text-xs font-bold w-6 h-6 rounded-md flex-shrink-0 flex items-center justify-center transition-all"
                          style={{
                            background: row.isRecurring ? "rgba(99,102,241,0.15)" : "transparent",
                            color: row.isRecurring ? "#6366f1" : "var(--muted)",
                            border: `1px solid ${row.isRecurring ? "#6366f1" : "var(--border)"}`,
                          }}
                        >
                          R
                        </button>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={row.amount}
                          onChange={(e) => updateRowAmount(row.id, e.target.value)}
                          className="text-sm font-mono text-right px-2 py-1 rounded-lg focus:outline-none w-24 flex-shrink-0"
                          style={{ background: "var(--muted-bg)", color: "var(--foreground)", border: "1px solid var(--border)" }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {error && (
                <p className="mx-6 mt-3 text-sm px-4 py-3 rounded-xl"
                  style={{ color: "#ef4444", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)" }}>
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        {/* ── Footer (review step only) ── */}
        {step === "review" && (
          <div className="flex items-center justify-between gap-3 p-4 flex-shrink-0"
            style={{ borderTop: "1px solid var(--border)" }}>
            <div className="text-sm" style={{ color: "var(--muted)" }}>
              Total: {formatCurrency(rows.filter((r) => r.selected && r.type === "debit").reduce((s, r) => s + r.amount, 0))} debits
              &nbsp;·&nbsp;
              {formatCurrency(rows.filter((r) => r.selected && r.type === "credit").reduce((s, r) => s + r.amount, 0))} credits
            </div>
            <button
              onClick={handleConfirm}
              disabled={selectedCount === 0}
              className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90"
              style={{ background: "var(--primary-gradient)" }}
            >
              Confirm {selectedCount} Transaction{selectedCount !== 1 ? "s" : ""}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
