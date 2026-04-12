"use client";

import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";

interface YearPickerProps {
  year: number;
  onChange: (year: number) => void;
}

const MIN_YEAR = 2018;

export function YearPicker({ year, onChange }: YearPickerProps) {
  const currentYear = new Date().getFullYear();

  return (
    <div
      className="flex items-center gap-1 rounded-xl px-2 py-1.5"
      style={{ background: "var(--card)", border: "1px solid var(--border)" }}
    >
      <button
        onClick={() => onChange(Math.max(MIN_YEAR, year - 1))}
        disabled={year <= MIN_YEAR}
        className="p-1.5 rounded-lg transition-colors hover:opacity-70 disabled:opacity-30"
        style={{ color: "var(--muted)" }}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <div className="flex items-center gap-2 px-3 min-w-[120px] justify-center">
        <Calendar className="w-4 h-4" style={{ color: "var(--primary)" }} />
        <span className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>{year}</span>
      </div>
      <button
        onClick={() => onChange(Math.min(currentYear, year + 1))}
        disabled={year >= currentYear}
        className="p-1.5 rounded-lg transition-colors hover:opacity-70 disabled:opacity-30"
        style={{ color: "var(--muted)" }}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
