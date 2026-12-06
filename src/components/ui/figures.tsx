"use client";

import { cn } from "@/lib/utils";
import { formatMoney, formatPct, splitCents } from "@/lib/utils";

type FigureSize = "hero" | "screen" | "large" | "kpi" | "balance";

const SIZES: Record<FigureSize, React.CSSProperties> = {
  hero:    { fontSize: "clamp(30px, 4vw, 52px)",    fontWeight: 700, letterSpacing: "-0.045em" },
  screen:  { fontSize: "clamp(24px, 2.6vw, 36px)",  fontWeight: 700, letterSpacing: "-0.04em" },
  large:   { fontSize: "clamp(20px, 1.9vw, 27px)",  fontWeight: 700, letterSpacing: "-0.03em" },
  kpi:     { fontSize: "clamp(17px, 1.55vw, 24px)", fontWeight: 600, letterSpacing: "-0.03em" },
  balance: { fontSize: 19,                          fontWeight: 600, letterSpacing: "-0.025em" },
};

/**
 * Every money figure on every screen. Mono, tabular, nowrap, true minus.
 * `hero` and `screen` render the cents at 0.5em in --ink3 per the type spec.
 */
export function Figure({
  amount,
  size = "kpi",
  tone,
  signed = false,
  sign = true,
  cents = true,
  className,
  style,
}: {
  amount: number;
  size?: FigureSize;
  tone?: "ink" | "em" | "bad" | "warn" | "ink2";
  signed?: boolean;
  sign?: boolean;
  cents?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const color = {
    ink: "var(--ink)", em: "var(--em)", bad: "var(--bad)",
    warn: "var(--warn)", ink2: "var(--ink2)",
  }[tone ?? "ink"];

  const dimCents = (size === "hero" || size === "screen") && cents;

  return (
    <span
      className={cn("mf-num whitespace-nowrap", className)}
      style={{ ...SIZES[size], color, ...style }}
    >
      {dimCents ? <HeroSplit amount={amount} signed={signed} sign={sign} /> : formatMoney(amount, { signed, sign, cents })}
    </span>
  );
}

function HeroSplit({ amount, signed, sign }: { amount: number; signed: boolean; sign: boolean }) {
  const { whole, cents } = splitCents(amount, { signed, sign });
  return (
    <>
      {whole}
      {cents && <span style={{ fontSize: "0.5em", color: "var(--ink3)" }}>{cents}</span>}
    </>
  );
}

/** Small mono text — masks, dates, tickers, metadata figures. */
export function Mono({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span className={cn("mf-num", className)} style={style}>
      {children}
    </span>
  );
}

/** The +4.1% · 30D style pill. */
export function DeltaPill({
  pct,
  suffix,
  tone,
}: {
  pct: number;
  suffix?: string;
  tone?: "em" | "bad" | "warn";
}) {
  const t = tone ?? (pct >= 0 ? "em" : "bad");
  const color = { em: "var(--em)", bad: "var(--bad)", warn: "var(--warn)" }[t];
  const bg = { em: "var(--emdim)", bad: "rgba(239,68,68,.13)", warn: "rgba(245,158,11,.14)" }[t];
  return (
    <span
      className="mf-num inline-flex items-center rounded-[5px] px-[7px] py-[4px] text-[10px] font-semibold"
      style={{ background: bg, color }}
    >
      {formatPct(pct, 1, true)}
      {suffix ? ` · ${suffix}` : ""}
    </span>
  );
}

/** Status / rating pill — On track, At risk, BUY, Fresh … */
export function Pill({
  children,
  tone = "ink",
  filled = false,
}: {
  children: React.ReactNode;
  tone?: "em" | "warn" | "bad" | "ink";
  filled?: boolean;
}) {
  const color = { em: "var(--em)", warn: "var(--warn)", bad: "var(--bad)", ink: "var(--ink2)" }[tone];
  const bg = filled
    ? { em: "var(--emdim)", warn: "rgba(245,158,11,.14)", bad: "rgba(239,68,68,.13)", ink: "var(--panel2)" }[tone]
    : "transparent";
  return (
    <span
      className="inline-flex items-center rounded-[5px] px-2 py-[3px] text-[10.5px] font-semibold tracking-[.06em]"
      style={{ background: bg, color, border: filled ? "none" : `1px solid var(--line)` }}
    >
      {children}
    </span>
  );
}
