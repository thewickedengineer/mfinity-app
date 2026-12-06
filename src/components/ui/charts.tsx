"use client";

import { formatMoney } from "@/lib/utils";

/**
 * Diverging daily flow — income grows up from the midline, spend grows down.
 * Plain SVG/flex rather than a chart library: the design has one visual
 * language and recharts' defaults fight it.
 */
export function DivergingFlow({
  rows,
  height = 190,
  hotSpend = 300,
  labels,
}: {
  rows: { date: string; income: number; spend: number }[];
  height?: number;
  hotSpend?: number;
  labels?: string[];
}) {
  const maxIncome = Math.max(...rows.map((r) => r.income), 0);
  const maxSpend = Math.max(...rows.map((r) => r.spend), 0);
  const max = Math.max(1, maxIncome, maxSpend);

  // A diverging chart with nothing on one side wastes half its canvas and reads
  // as broken, so collapse to a single direction when one side is empty.
  const hasIncome = maxIncome > 0;
  const hasSpend = maxSpend > 0;
  const diverging = hasIncome && hasSpend;

  const track = diverging ? height / 2 : height;

  return (
    <div>
      <div className="flex items-stretch gap-[2px]" style={{ height }}>
        {rows.map((r) => {
          const hot = r.spend > hotSpend;
          const spendBar = (
            <div
              style={{
                height: r.spend === 0 ? 0 : Math.max(2, (r.spend / max) * track),
                background: hot ? "var(--warn)" : "var(--ink3)",
                opacity: hot ? 1 : 0.55,
                borderRadius: diverging ? "0 0 2px 2px" : "2px 2px 0 0",
              }}
            />
          );
          const incomeBar = (
            <div
              style={{
                height: r.income === 0 ? 0 : Math.max(2, (r.income / max) * track),
                background: "var(--em)",
                borderRadius: "2px 2px 0 0",
              }}
            />
          );

          return (
            <div
              key={r.date}
              className="flex flex-1 flex-col"
              title={`${r.date} · in ${formatMoney(r.income)} · out ${formatMoney(r.spend)}`}
            >
              {diverging ? (
                <>
                  <div className="flex flex-col justify-end" style={{ height: track }}>{incomeBar}</div>
                  <div style={{ height: 1, background: "var(--line)" }} />
                  <div className="flex flex-col" style={{ height: track }}>{spendBar}</div>
                </>
              ) : (
                <>
                  {/* Only one side has data — grow from a baseline instead of
                      hanging half the chart off an empty midline. */}
                  <div className="flex flex-1 flex-col justify-end">{hasIncome ? incomeBar : spendBar}</div>
                  <div style={{ height: 1, background: "var(--line)" }} />
                </>
              )}
            </div>
          );
        })}
      </div>
      {labels && (
        <div className="mt-1.5 flex justify-between">
          {labels.map((l) => (
            <span key={l} className="mf-num text-[9.5px] uppercase tracking-[.13em]" style={{ color: "var(--ink3)" }}>
              {l}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Paired income/spend bars, one pair per month. */
export function PairedBars({
  rows,
  height = 140,
  highlight,
}: {
  rows: { month: string; income: number; spend: number }[];
  height?: number;
  highlight?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income, r.spend)));

  return (
    <div>
      <div className="flex items-end gap-1.5" style={{ height }}>
        {rows.map((r) => (
          <div key={r.month} className="flex flex-1 items-end justify-center gap-[3px]" style={{ height: "100%" }}>
            <div
              title={`Income ${formatMoney(r.income)}`}
              style={{
                width: "44%", height: `${Math.max(1, (r.income / max) * 100)}%`,
                background: "var(--em)", borderRadius: "2px 2px 0 0",
              }}
            />
            <div
              title={`Spend ${formatMoney(r.spend)}`}
              style={{
                width: "44%", height: `${Math.max(1, (r.spend / max) * 100)}%`,
                background: "var(--ink3)", opacity: 0.55, borderRadius: "2px 2px 0 0",
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {rows.map((r) => {
          const [y, m] = r.month.split("-").map(Number);
          return (
            <span
              key={r.month}
              className="mf-num flex-1 text-center text-[9.5px]"
              style={{ color: r.month === highlight ? "var(--em)" : "var(--ink3)" }}
            >
              {new Date(y, m - 1).toLocaleDateString("en-US", { month: "narrow" })}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Area sparkline for the net-worth hero. */
export function Sparkline({
  points,
  height = 80,
  color = "#10b981",
}: {
  points: number[];
  height?: number;
  color?: string;
}) {
  if (points.length < 2) {
    return <div style={{ height }} className="flex items-center text-[11px]" />;
  }

  const W = 600;
  const H = 90;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = W / (points.length - 1);

  const coords = points.map((p, i) => [i * step, H - ((p - min) / span) * (H - 8) - 4] as const);
  const line = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  const gradientId = `mf-spark-${Math.round(min)}-${points.length}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: "100%", height }} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
