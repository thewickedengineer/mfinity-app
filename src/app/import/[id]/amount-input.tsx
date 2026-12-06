"use client";

import { useState } from "react";

/** Accepts "1,234.5" or "$1234.50". Null when it isn't an amount above zero. */
function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return value > 0 && value < 1e12 ? value : null;
}

/** Edits a positive amount. Commits on blur or Enter; Escape, or anything that
 *  isn't an amount, puts the last good value back. */
export function AmountInput({
  value, onCommit, label, className, style,
}: {
  value: number | undefined;
  onCommit: (value: number) => void;
  label: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === undefined ? "" : value.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const invalid = draft !== null && draft.trim() !== "" && parseAmount(draft) === null;

  function commit() {
    const next = draft === null ? null : parseAmount(draft);
    setDraft(null);
    if (next !== null && next !== value) onCommit(next);
  }

  return (
    <input
      inputMode="decimal"
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={draft ?? shown}
      placeholder="0.00"
      onFocus={(e) => { setDraft(shown); e.target.select(); }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(shown);
      }}
      className={`mf-num rounded-md px-1.5 py-1 text-[12px] font-semibold outline-none ${className ?? ""}`}
      style={{
        background: "var(--panel2)",
        border: `1px solid ${invalid ? "var(--bad)" : "var(--line)"}`,
        color: "var(--ink)",
        ...style,
      }}
    />
  );
}
