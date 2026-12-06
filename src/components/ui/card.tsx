"use client";

import { cn } from "@/lib/utils";

/**
 * Elevation in this design is never a shadow — it is --panel/--panel2 plus a
 * 1px --line hairline. `accent` swaps the border to --em and lays the sheen
 * over the top (the AI panels); `warn` is the amber-bordered variant.
 */
export function Card({
  children,
  className,
  accent,
  warn,
  padded = true,
  style,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  accent?: boolean;
  warn?: boolean;
  padded?: boolean;
}) {
  const border = accent ? "var(--em)" : warn ? "var(--warn)" : "var(--line)";
  return (
    <div
      className={cn("relative overflow-hidden rounded-xl", padded && "p-4", className)}
      style={{ background: "var(--panel)", border: `1px solid ${border}`, ...style }}
      {...rest}
    >
      {accent && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: "var(--sheen)" }}
        />
      )}
      <div className="relative">{children}</div>
    </div>
  );
}

/**
 * Card header: optional mono step marker ("01"), title, optional trailing
 * count badge, and a right-hand slot for controls.
 */
export function CardHeader({
  step,
  title,
  icon,
  count,
  countTone = "warn",
  right,
  className,
}: {
  step?: string;
  title: string;
  icon?: React.ReactNode;
  count?: number | string;
  countTone?: "warn" | "em" | "ink";
  right?: React.ReactNode;
  className?: string;
}) {
  const tone =
    countTone === "em"
      ? { bg: "var(--emdim)", fg: "var(--em)" }
      : countTone === "ink"
        ? { bg: "var(--panel2)", fg: "var(--ink2)" }
        : { bg: "rgba(245,158,11,.14)", fg: "var(--warn)" };

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {step && (
        <span className="mf-num text-[10px] font-bold tracking-[.14em]" style={{ color: "var(--ink3)" }}>
          {step}
        </span>
      )}
      {icon}
      <h2 className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
        {title}
      </h2>
      {count !== undefined && (
        <span
          className="mf-num rounded px-1.5 py-0.5 text-[9.5px] font-bold"
          style={{ background: tone.bg, color: tone.fg }}
        >
          {count}
        </span>
      )}
      {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
    </div>
  );
}

/** 10px/700/.14em uppercase label — the design's eyebrow. */
export function Eyebrow({
  children,
  tone = "ink3",
  className,
}: {
  children: React.ReactNode;
  tone?: "ink3" | "em" | "warn" | "bad";
  className?: string;
}) {
  const color = { ink3: "var(--ink3)", em: "var(--em)", warn: "var(--warn)", bad: "var(--bad)" }[tone];
  return (
    <div
      className={cn("text-[10px] font-bold uppercase tracking-[.14em]", className)}
      style={{ color }}
    >
      {children}
    </div>
  );
}

/** Hairline-divided auto-fit row. Every multi-column row in the design uses
 *  auto-fit/minmax so the main column survives the 376px Chanakya dock. */
export function AutoGrid({
  children,
  min = 300,
  gap = 14,
  className,
  style,
}: {
  children: React.ReactNode;
  min?: number;
  gap?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={className}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`,
        gap,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
