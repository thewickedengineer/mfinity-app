"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { monthLabelShort } from "@/lib/utils";

interface MonthPickerProps {
  month: string; // YYYY-MM
  onChange: (month: string) => void;
}

/** Header month cursor: chevrons flanking a mono SEP 2026 label. */
export function MonthPicker({ month, onChange }: MonthPickerProps) {
  const [year, m] = month.split("-").map(Number);

  function shift(delta: number) {
    const d = new Date(year, m - 1 + delta);
    onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }

  return (
    <div
      className="flex items-center gap-0.5 rounded-[9px] p-[3px]"
      style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
    >
      <button
        onClick={() => shift(-1)}
        aria-label="Previous month"
        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md transition-colors duration-150 sm:min-h-0 sm:min-w-0 sm:p-1"
        style={{ color: "var(--ink2)" }}
      >
        <ChevronLeft style={{ width: 15, height: 15 }} />
      </button>
      <span
        className="mf-num min-w-[76px] text-center text-[12.5px] font-semibold tracking-[.02em]"
        style={{ color: "var(--ink)" }}
      >
        {monthLabelShort(month)}
      </span>
      <button
        onClick={() => shift(1)}
        aria-label="Next month"
        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md transition-colors duration-150 sm:min-h-0 sm:min-w-0 sm:p-1"
        style={{ color: "var(--ink2)" }}
      >
        <ChevronRight style={{ width: 15, height: 15 }} />
      </button>
    </div>
  );
}
