const MINUS = "−"; // U+2212 true minus — never a hyphen on a figure

export function cn(...classes: (string | undefined | false | null)[]): string {
  return classes.filter(Boolean).join(" ");
}

// ── Money ───────────────────────────────────────────────────────────────────

interface MoneyOptions {
  /** Show cents. Default true. Ignored for sub-dollar amounts, which would
   *  otherwise render as a misleading "$0". */
  cents?: boolean;
  /** Always show a leading + on positives. Default false. */
  signed?: boolean;
  /** Render the value's own sign. Default true — pass false for figures whose
   *  sign is carried by colour or a label instead (e.g. a card's "owing"). */
  sign?: boolean;
}

/**
 * The single money formatter. Uses a true minus (U+2212), not a hyphen —
 * this is most of what makes the figures read as a financial tool.
 */
export function formatMoney(amount: number, options: MoneyOptions = {}): string {
  const { cents = true, signed = false, sign = true } = options;
  const abs = Math.abs(amount);
  // A real $0.10 shown as "$0" reads as nothing at all, so keep cents whenever
  // rounding would collapse the figure to zero.
  const withCents = cents || (abs > 0 && abs < 1);
  const body = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: withCents ? 2 : 0,
    maximumFractionDigits: withCents ? 2 : 0,
  }).format(abs);

  if (!sign) return body;
  if (amount < 0) return MINUS + body;
  return signed ? "+" + body : body;
}

/** Legacy name kept so not-yet-reworked screens keep compiling. */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(amount);
}

/** Splits a formatted figure so cents can be rendered smaller and dimmer. */
export function splitCents(amount: number, options: MoneyOptions = {}): { whole: string; cents: string } {
  const full = formatMoney(amount, { ...options, cents: true });
  const i = full.lastIndexOf(".");
  return i === -1 ? { whole: full, cents: "" } : { whole: full.slice(0, i), cents: full.slice(i) };
}

export function formatPct(value: number, digits = 1, signed = false): string {
  const abs = Math.abs(value).toFixed(digits);
  if (value < 0) return `${MINUS}${abs}%`;
  return signed ? `+${abs}%` : `${abs}%`;
}

export function formatSignedNumber(value: number, digits = 2): string {
  const abs = Math.abs(value).toFixed(digits);
  return value < 0 ? MINUS + abs : "+" + abs;
}

// ── Dates & months ──────────────────────────────────────────────────────────

/** YYYY-MM for a date string, computed from its calendar parts (no TZ shift). */
export function getMonthKey(dateStr: string): string {
  const iso = dateStr.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.slice(0, 7);
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "2026-09" → "SEP 2026" — the header's month-picker label. */
export function monthLabelShort(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${new Date(y, m - 1).toLocaleDateString("en-US", { month: "short" }).toUpperCase()} ${y}`;
}

/** "2026-09" → "September 2026" */
export function monthLabelLong(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

export function getMonthYear(dateStr: string): string {
  return monthLabelLong(getMonthKey(dateStr));
}

/** "Today · Sep 18" style day labels for the grouped transaction table. */
export function dayLabel(dateStr: string, today = new Date()): string {
  const iso = dateStr.slice(0, 10);
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((t.getTime() - date.getTime()) / 86400000);
  const short = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (diff === 0) return `Today · ${short}`;
  if (diff === 1) return `Yesterday · ${short}`;
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** "3h ago" / "2d ago" — used on research caches and recent imports. */
export function relativeTime(iso: string, now = Date.now()): string {
  const diff = now - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Whole days from today to an ISO date. Negative when in the past. */
export function daysUntil(dateStr: string, today = new Date()): number {
  const iso = dateStr.slice(0, 10);
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.round((target - t) / 86400000);
}
