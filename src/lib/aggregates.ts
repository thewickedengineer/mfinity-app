import type {
  Account, AccountType, BalanceSnapshot, CategoryGoal, InvestmentHolding, StatementFacts,
  Transaction, TransactionCategory,
} from "./types";
import { CATEGORY_CONFIG } from "./types";
import { daysInMonth, daysUntil, getMonthKey, shiftMonth } from "./utils";

/**
 * Every aggregate on every screen lives here and is computed from rows —
 * never stored, never duplicated. A total that disagrees with the list
 * beneath it destroys trust faster than any visual defect.
 */

// ── Net worth & balances ────────────────────────────────────────────────────

export const CASH_TYPES = new Set(["chequing", "savings"]);

export function cashOnHand(accounts: Account[]): number {
  return accounts.filter((a) => CASH_TYPES.has(a.type)).reduce((s, a) => s + a.balance, 0);
}

/** Credit-card balances are stored as a liability; returned here as a positive owing. */
export function cardDebt(accounts: Account[]): number {
  return accounts.filter((a) => a.type === "credit_card").reduce((s, a) => s + Math.abs(a.balance), 0);
}

/** What a card asks for by its due date: the statement's amount, else all that is owing. */
export function amountDue(account: Account): number {
  return account.paymentDue ?? Math.abs(account.balance);
}

// ── A single statement ──────────────────────────────────────────────────────

export interface StatementTotals {
  /** Initial balance, when the statement prints one. */
  opening?: number;
  moneyIn: number;
  moneyOut: number;
  /** Initial balance carried through the rows. Undefined without one. */
  computed?: number;
  /** The closing balance to keep: what the rows add up to, else what is printed. */
  closing: number;
  /** Cards only: what to pay by the due date. */
  paymentDue?: number;
  /** Printed closing balance minus what the rows add up to, when they disagree. */
  gap?: number;
}

const cents = (v: number) => Math.round(v * 100) / 100;

/** `rows` are every real row on the statement, including any already added before. */
export function statementTotals(
  rows: Pick<Transaction, "amount" | "type">[],
  facts: StatementFacts,
  accountType: AccountType
): StatementTotals {
  const sum = (type: "credit" | "debit") =>
    cents(rows.filter((r) => r.type === type).reduce((s, r) => s + r.amount, 0));
  const moneyIn = sum("credit");
  const moneyOut = sum("debit");
  const isCard = accountType === "credit_card";
  // A card's balance is what is owed, so spending raises it and payments lower it.
  const change = cents(isCard ? moneyOut - moneyIn : moneyIn - moneyOut);

  const opening = facts.previousBalance;
  const printed = facts.closingBalance;
  const computed = opening !== undefined ? cents(opening + change) : undefined;
  const closing = isCard ? computed ?? printed ?? change : printed ?? computed ?? change;
  const gap = computed !== undefined && printed !== undefined ? cents(printed - computed) : 0;

  return {
    opening, moneyIn, moneyOut, computed, closing,
    paymentDue: isCard ? facts.paymentDue ?? printed ?? closing : undefined,
    gap: Math.abs(gap) > 0.05 ? gap : undefined,
  };
}

export function invested(holdings: InvestmentHolding[], accounts: Account[] = []): number {
  const fromHoldings = holdings.reduce((s, h) => s + h.marketValue, 0);
  // Investment accounts with a statement balance but no holdings rows still count.
  const withoutHoldings = accounts
    .filter((a) => a.type === "investment" && !holdings.some((h) => h.accountId === a.id))
    .reduce((s, a) => s + a.balance, 0);
  return fromHoldings + withoutHoldings;
}

export function netWorth(accounts: Account[], holdings: InvestmentHolding[]): number {
  return cashOnHand(accounts) + invested(holdings, accounts) - cardDebt(accounts);
}

/**
 * Net worth over time from balance snapshots: each point carries the latest
 * known balance of every account as of that day. Returns oldest → newest.
 */
export function netWorthSeries(
  snapshots: BalanceSnapshot[],
  accounts: Account[],
  holdings: InvestmentHolding[],
  days = 30
): { date: string; value: number }[] {
  if (snapshots.length === 0) return [];

  const typeOf = new Map(accounts.map((a) => [a.id, a.type]));
  const sorted = [...snapshots].sort((a, b) => a.asOf.localeCompare(b.asOf));
  const dates = [...new Set(sorted.map((s) => s.asOf))];
  const cutoff = dates[dates.length - 1];
  const start = new Date(cutoff);
  start.setDate(start.getDate() - days);
  const startIso = start.toISOString().slice(0, 10);

  const latest = new Map<string, number>();
  const investedNow = invested(holdings, accounts);
  const series: { date: string; value: number }[] = [];

  for (const date of dates) {
    for (const s of sorted.filter((x) => x.asOf === date)) latest.set(s.accountId, s.balance);
    if (date < startIso) continue;

    let value = investedNow;
    for (const [id, balance] of latest) {
      const type = typeOf.get(id);
      if (type === "credit_card") value -= Math.abs(balance);
      else if (CASH_TYPES.has(type ?? "")) value += balance;
    }
    series.push({ date, value });
  }

  return series;
}

/** Percentage change across a series; 0 when there aren't two points. */
export function seriesDelta(series: { value: number }[]): { absolute: number; pct: number } {
  if (series.length < 2) return { absolute: 0, pct: 0 };
  const first = series[0].value;
  const last = series[series.length - 1].value;
  return { absolute: last - first, pct: first === 0 ? 0 : ((last - first) / Math.abs(first)) * 100 };
}

// ── Credit-card cycle & utilisation ─────────────────────────────────────────

export function utilisation(account: Account): number | null {
  if (account.type !== "credit_card" || !account.creditLimit) return null;
  return (Math.abs(account.balance) / account.creditLimit) * 100;
}

export interface Cycle {
  transactions: Transaction[];
  from: string;
  to: string;
  /** True when the window came from a real statement close date rather than
   *  a fallback, so the UI can avoid calling a guess "this cycle". */
  fromStatement: boolean;
}

/**
 * The account's current billing cycle: everything after the last statement
 * close. Without a statement date there is no cycle to speak of, so fall back
 * to the most recent calendar month that actually has activity — and say so,
 * rather than summing all history and labelling it a cycle.
 */
export function accountCycle(account: Account, transactions: Transaction[], today = new Date()): Cycle {
  const mine = transactions
    .filter((t) => t.accountName === account.name)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (mine.length === 0) {
    const iso = today.toISOString().slice(0, 10);
    return { transactions: [], from: iso, to: iso, fromStatement: false };
  }

  const todayIso = today.toISOString().slice(0, 10);
  const close = account.statementCloseDate;

  if (close) {
    const rows = mine.filter((t) => t.date.slice(0, 10) > close && t.date.slice(0, 10) <= todayIso);
    return { transactions: rows, from: close, to: todayIso, fromStatement: true };
  }

  const latestMonth = getMonthKey(mine[mine.length - 1].date);
  const rows = mine.filter((t) => getMonthKey(t.date) === latestMonth);
  return {
    transactions: rows,
    from: rows[0]?.date.slice(0, 10) ?? `${latestMonth}-01`,
    to: rows[rows.length - 1]?.date.slice(0, 10) ?? `${latestMonth}-01`,
    fromStatement: false,
  };
}

/** The most recent activity on an account — used where "this month" would be
 *  empty because the latest imported statement is older than today. */
export function lastActivity(
  account: Account,
  transactions: Transaction[]
): { count: number; spent: number; latest: string } | null {
  const mine = transactions.filter((t) => t.accountName === account.name);
  if (mine.length === 0) return null;

  const latest = mine.reduce((max, t) => (t.date > max ? t.date : max), mine[0].date).slice(0, 10);
  const month = getMonthKey(latest);
  const inMonth = mine.filter((t) => getMonthKey(t.date) === month);

  return {
    count: inMonth.length,
    spent: inMonth.filter((t) => t.type === "debit").reduce((s, t) => s + t.amount, 0),
    latest,
  };
}

/**
 * The spend level above which a day is drawn as notable. The design specifies a
 * flat $300, which was tuned to its sample data — scale it to the actual month
 * instead so the highlight means "unusual for you" rather than "over $300".
 */
export function hotDayThreshold(amounts: number[], floor = 150): number {
  const active = amounts.filter((a) => a > 0);
  if (active.length === 0) return floor;
  const mean = active.reduce((s, a) => s + a, 0) / active.length;
  return Math.max(floor, mean * 2);
}

/** Per-day spend across a window — the account-detail daily strip. */
export function dailySpend(transactions: Transaction[], from: string, to: string): { date: string; amount: number }[] {
  const byDay = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== "debit") continue;
    const d = t.date.slice(0, 10);
    if (d < from || d > to) continue;
    byDay.set(d, (byDay.get(d) ?? 0) + t.amount);
  }
  const out: { date: string; amount: number }[] = [];
  const cursor = new Date(from);
  const end = new Date(to);
  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    out.push({ date: iso, amount: byDay.get(iso) ?? 0 });
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

// ── Month summaries ─────────────────────────────────────────────────────────

export interface MonthSummary {
  income: number;
  spend: number;
  net: number;
  fixed: number;
  discretionary: number;
  count: number;
}

/** Credits on a credit card are payments to the card, not income. */
export function isIncome(t: Transaction): boolean {
  return t.type === "credit" && t.accountType !== "credit_card";
}

export function monthTransactions(transactions: Transaction[], month: string): Transaction[] {
  return transactions.filter((t) => getMonthKey(t.date) === month);
}

export function summarise(transactions: Transaction[]): MonthSummary {
  const income = transactions.filter(isIncome).reduce((s, t) => s + t.amount, 0);
  const debits = transactions.filter((t) => t.type === "debit");
  const spend = debits.reduce((s, t) => s + t.amount, 0);
  const fixed = debits.filter((t) => t.isRecurring).reduce((s, t) => s + t.amount, 0);
  return { income, spend, net: income - spend, fixed, discretionary: spend - fixed, count: transactions.length };
}

/** Income growing up, spend growing down — the Month view's diverging chart. */
export function dailyFlow(transactions: Transaction[], month: string): { date: string; income: number; spend: number }[] {
  const days = daysInMonth(month);
  const rows = Array.from({ length: days }, (_, i) => ({
    date: `${month}-${String(i + 1).padStart(2, "0")}`,
    income: 0,
    spend: 0,
  }));
  for (const t of monthTransactions(transactions, month)) {
    const day = Number(t.date.slice(8, 10));
    if (!day || day > days) continue;
    if (isIncome(t)) rows[day - 1].income += t.amount;
    else if (t.type === "debit") rows[day - 1].spend += t.amount;
  }
  return rows;
}

export function monthlyTrend(
  transactions: Transaction[],
  endMonth: string,
  months = 12
): { month: string; income: number; spend: number }[] {
  const out: { month: string; income: number; spend: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = shiftMonth(endMonth, -i);
    const s = summarise(monthTransactions(transactions, m));
    out.push({ month: m, income: s.income, spend: s.spend });
  }
  return out;
}

// ── Category rollups ────────────────────────────────────────────────────────

export interface CategoryRow {
  category: TransactionCategory;
  amount: number;
  pct: number;
  count: number;
}

export function categoryRollup(transactions: Transaction[]): CategoryRow[] {
  const map = new Map<TransactionCategory, { amount: number; count: number }>();
  let total = 0;
  for (const t of transactions) {
    if (t.type !== "debit") continue;
    const cur = map.get(t.category) ?? { amount: 0, count: 0 };
    cur.amount += t.amount;
    cur.count += 1;
    map.set(t.category, cur);
    total += t.amount;
  }
  return [...map.entries()]
    .filter(([, v]) => v.amount > 0)
    .map(([category, v]) => ({ category, amount: v.amount, count: v.count, pct: total ? (v.amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

/** Each category's spend vs its 3-month average — the Month view delta column. */
export function categoryDeltas(
  transactions: Transaction[],
  month: string
): Map<TransactionCategory, number | null> {
  const current = new Map(categoryRollup(monthTransactions(transactions, month)).map((r) => [r.category, r.amount]));
  const priorMonths = [1, 2, 3].map((i) => shiftMonth(month, -i));
  const priorRows = priorMonths.map((m) => new Map(categoryRollup(monthTransactions(transactions, m)).map((r) => [r.category, r.amount])));

  const out = new Map<TransactionCategory, number | null>();
  for (const [category, amount] of current) {
    const samples = priorRows.map((m) => m.get(category)).filter((v): v is number => v !== undefined);
    if (samples.length === 0) { out.set(category, null); continue; }
    const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
    out.set(category, avg === 0 ? null : ((amount - avg) / avg) * 100);
  }
  return out;
}

export function spendByAccount(transactions: Transaction[]): { name: string; amount: number; pct: number }[] {
  const map = new Map<string, number>();
  let total = 0;
  for (const t of transactions) {
    if (t.type !== "debit") continue;
    map.set(t.accountName, (map.get(t.accountName) ?? 0) + t.amount);
    total += t.amount;
  }
  return [...map.entries()]
    .map(([name, amount]) => ({ name, amount, pct: total ? (amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

export function incomeSources(transactions: Transaction[]): { name: string; amount: number; pct: number; count: number }[] {
  const map = new Map<string, { amount: number; count: number }>();
  let total = 0;
  for (const t of transactions) {
    if (!isIncome(t)) continue;
    const cur = map.get(t.description) ?? { amount: 0, count: 0 };
    cur.amount += t.amount;
    cur.count += 1;
    map.set(t.description, cur);
    total += t.amount;
  }
  return [...map.entries()]
    .map(([name, v]) => ({ name, amount: v.amount, count: v.count, pct: total ? (v.amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

// ── Goals ───────────────────────────────────────────────────────────────────

export type GoalState = "on_track" | "at_risk" | "over";

export interface GoalStatus {
  goal: CategoryGoal;
  spent: number;
  /** Spend extrapolated to the end of the month at the current pace. */
  projected: number;
  left: number;
  pct: number;
  projectedPct: number;
  state: GoalState;
}

export function goalStatus(
  goal: CategoryGoal,
  monthTx: Transaction[],
  month: string,
  today = new Date()
): GoalStatus {
  const spent = monthTx
    .filter((t) => t.type === "debit" && t.category === goal.category)
    .reduce((s, t) => s + t.amount, 0);

  const total = daysInMonth(month);
  const isCurrent = month === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const elapsed = isCurrent ? Math.max(1, today.getDate()) : total;
  const projected = isCurrent ? (spent / elapsed) * total : spent;

  const pct = goal.monthlyCap ? (spent / goal.monthlyCap) * 100 : 0;
  const projectedPct = goal.monthlyCap ? (projected / goal.monthlyCap) * 100 : 0;

  const state: GoalState = pct > 100 ? "over" : projectedPct > 100 || pct > 85 ? "at_risk" : "on_track";

  return { goal, spent, projected, left: goal.monthlyCap - spent, pct, projectedPct, state };
}

export function goalColor(state: GoalState): string {
  return state === "over" ? "var(--bad)" : state === "at_risk" ? "var(--warn)" : "var(--em)";
}

// ── Attention queue (Overview) ──────────────────────────────────────────────

export interface AttentionItem {
  kind: "payment_due" | "statement_closing" | "needs_review" | "over_budget";
  title: string;
  body: string;
  amount?: number;
  tone: "warn" | "bad" | "em";
  href?: string;
}

export function attentionItems(
  accounts: Account[],
  transactions: Transaction[],
  goals: GoalStatus[] = [],
  today = new Date()
): AttentionItem[] {
  const items: AttentionItem[] = [];

  for (const a of accounts) {
    if (a.type !== "credit_card") continue;

    if (a.paymentDueDate) {
      const days = daysUntil(a.paymentDueDate, today);
      if (days >= 0 && days <= 14) {
        items.push({
          kind: "payment_due",
          title: `${a.name} payment due`,
          body: days === 0 ? "Due today" : `Due in ${days} day${days === 1 ? "" : "s"}`,
          amount: amountDue(a),
          tone: days <= 3 ? "bad" : "warn",
          href: `/accounts/${a.id}`,
        });
      }
    }

    if (a.statementCloseDate) {
      const days = daysUntil(a.statementCloseDate, today);
      if (days >= 0 && days <= 3) {
        items.push({
          kind: "statement_closing",
          title: `${a.name} statement closing`,
          body: days === 0 ? "Closes today" : `Closes in ${days} day${days === 1 ? "" : "s"}`,
          tone: "warn",
          href: `/accounts/${a.id}`,
        });
      }
    }
  }

  const review = transactions.filter((t) => t.needsReview).length;
  if (review > 0) {
    items.push({
      kind: "needs_review",
      title: `${review} transaction${review === 1 ? "" : "s"} need review`,
      body: "Categorised below the confidence threshold",
      tone: "warn",
      href: "/transactions?review=1",
    });
  }

  for (const g of goals) {
    if (g.state !== "over") continue;
    items.push({
      kind: "over_budget",
      title: `Over your ${CATEGORY_CONFIG[g.goal.category].label} cap`,
      body: `Cap exceeded this month`,
      amount: g.spent - g.goal.monthlyCap,
      tone: "bad",
      href: "/goals",
    });
  }

  const order = { bad: 0, warn: 1, em: 2 };
  return items.sort((a, b) => order[a.tone] - order[b.tone]);
}
