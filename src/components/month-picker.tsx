"use client";

import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";

interface MonthPickerProps {
  month: string; // YYYY-MM
  onChange: (month: string) => void;
}

export function MonthPicker({ month, onChange }: MonthPickerProps) {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(year, m - 1);
  const label = date.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  function shift(delta: number) {
    const d = new Date(year, m - 1 + delta);
    const newMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    onChange(newMonth);
  }

  return (
    <div
      className="flex items-center gap-1 rounded-xl px-2 py-1.5"
      style={{ background: "var(--card)", border: "1px solid var(--border)" }}
    >
      <button
        onClick={() => shift(-1)}
        className="p-1.5 rounded-lg transition-colors hover:opacity-70"
        style={{ color: "var(--muted)" }}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <div className="flex items-center gap-2 px-3 min-w-[160px] justify-center">
        <Calendar className="w-4 h-4" style={{ color: "var(--primary)" }} />
        <span className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>{label}</span>
      </div>
      <button
        onClick={() => shift(1)}
        className="p-1.5 rounded-lg transition-colors hover:opacity-70"
        style={{ color: "var(--muted)" }}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
