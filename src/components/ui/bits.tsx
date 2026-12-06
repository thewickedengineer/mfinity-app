"use client";

import { cn } from "@/lib/utils";

/**
 * Progress bar. Height drives the radius (half the height) per the spec:
 * 3px compact · 5px standard · 6px · 8px on goals.
 * `marker` draws a vertical line at a percentage — the 30% credit-utilisation
 * line on Account detail and the projection marker on Goals.
 */
export function ProgressBar({
  value,
  height = 5,
  color = "var(--em)",
  track = "var(--line)",
  marker,
  markerColor = "var(--ink2)",
  className,
}: {
  value: number; // 0–100
  height?: number;
  color?: string;
  track?: string;
  marker?: number;
  markerColor?: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("relative w-full overflow-hidden", className)}
      style={{ height, background: track, borderRadius: height / 2 }}
    >
      <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: height / 2 }} />
      {marker !== undefined && (
        <div
          aria-hidden
          className="absolute top-0"
          style={{
            left: `${Math.max(0, Math.min(100, marker))}%`,
            width: 1,
            height: "100%",
            background: markerColor,
            opacity: 0.55,
          }}
        />
      )}
    </div>
  );
}

/** Stacked proportional bar — spend by account, portfolio allocation. */
export function StackedBar({
  segments,
  height = 12,
  gap = 2,
}: {
  segments: { label: string; value: number; color: string }[];
  height?: number;
  gap?: number;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <div className="flex w-full" style={{ height, gap }}>
      {segments.map((s) => (
        <div
          key={s.label}
          title={s.label}
          style={{ width: `${(s.value / total) * 100}%`, background: s.color, borderRadius: 6 }}
        />
      ))}
    </div>
  );
}

/** Small square legend swatch. */
export function Swatch({ color, size = 9 }: { color: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0"
      style={{ width: size, height: size, background: color, borderRadius: 2 }}
    />
  );
}

/** Loading placeholder — a --panel2 block at the final element's dimensions. */
export function Skeleton({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={cn("mf-pulse rounded-lg", className)}
      style={{ background: "var(--panel2)", ...style }}
    />
  );
}

/** Segmented control — holdings tabs, research horizons. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-lg p-0.5" style={{ background: "var(--panel2)" }}>
      {options.map((o) => {
        const active = o === value;
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            className="rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors duration-150"
            style={{
              background: active ? "var(--emdim)" : "transparent",
              color: active ? "var(--em)" : "var(--ink3)",
            }}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

/** The design's button set: primary (--em fill, near-black text), ghost
 *  (--emdim fill, --em text) and quiet (hairline box). */
export function Button({
  variant = "quiet",
  size = "md",
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "quiet" | "danger";
  size?: "sm" | "md";
}) {
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-all duration-150 disabled:opacity-45 disabled:pointer-events-none";
  const sizing = size === "sm" ? "px-2.5 py-1.5 text-[11.5px]" : "px-3 py-2 text-[12.5px]";

  const styles: Record<string, React.CSSProperties> = {
    primary: { background: "var(--em)", color: "var(--on-em)", border: "1px solid var(--em)" },
    ghost:   { background: "var(--emdim)", color: "var(--em)", border: "1px solid var(--em)" },
    quiet:   { background: "transparent", color: "var(--ink2)", border: "1px solid var(--line)" },
    danger:  { background: "transparent", color: "var(--bad)", border: "1px solid var(--line)" },
  };

  return (
    <button className={cn(base, sizing, className)} style={styles[variant]} {...rest}>
      {children}
    </button>
  );
}

/** Empty state — the dashed-border pattern from the Accounts CTA. */
export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-2 rounded-xl px-6 py-10 text-center"
      style={{ border: "1px dashed var(--line2)" }}
    >
      {icon}
      <p className="text-[13px] font-semibold" style={{ color: "var(--ink)" }}>{title}</p>
      {body && (
        <p className="max-w-sm text-[12px] leading-[1.55]" style={{ color: "var(--ink2)" }}>{body}</p>
      )}
      {action && <div className="mt-1.5">{action}</div>}
    </div>
  );
}
