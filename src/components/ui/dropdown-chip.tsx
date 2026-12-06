"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

export interface ChipOption {
  value: string;
  label: string;
}

/**
 * Filter chip with a popover list. Active (non-default) chips take the
 * --emdim fill with an --em border and text.
 */
export function DropdownChip({
  label,
  value,
  options,
  onChange,
  defaultValue = "",
}: {
  label: string;
  value: string;
  options: ChipOption[];
  onChange: (v: string) => void;
  defaultValue?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const active = value !== defaultValue;

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const current = options.find((o) => o.value === value);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-[7px] text-[12px] font-medium transition-colors duration-150"
        style={{
          background: active ? "var(--emdim)" : "var(--panel)",
          border: `1px solid ${active ? "var(--em)" : "var(--line)"}`,
          color: active ? "var(--em)" : "var(--ink2)",
        }}
      >
        <span className="max-w-[160px] truncate">{current?.label ?? label}</span>
        <ChevronDown style={{ width: 12, height: 12 }} />
      </button>

      {open && (
        <div
          className="mf-rise absolute left-0 top-[calc(100%+4px)] z-20 max-h-64 w-max min-w-full overflow-y-auto rounded-lg py-1"
          style={{ background: "var(--panel)", border: "1px solid var(--line2)" }}
        >
          {options.map((o) => (
            <button
              key={o.value}
              onClick={() => { onChange(o.value); setOpen(false); }}
              className="block w-full px-3 py-1.5 text-left text-[12px] transition-colors duration-150"
              style={{ color: o.value === value ? "var(--em)" : "var(--ink2)" }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
