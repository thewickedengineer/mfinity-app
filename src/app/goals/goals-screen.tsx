"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, TrendingUp, TrendingDown, CircleAlert, Check, X } from "lucide-react";
import type { CategoryGoal, Transaction, TransactionCategory } from "@/lib/types";
import { CATEGORY_CONFIG } from "@/lib/types";
import { Card, CardHeader, Eyebrow, AutoGrid } from "@/components/ui/card";
import { Figure, Mono, Pill } from "@/components/ui/figures";
import { ProgressBar, Button, EmptyState } from "@/components/ui/bits";
import { CategoryChip } from "@/components/ui/icon-chip";
import { useMonthParam } from "@/lib/use-month-param";
import {
  categoryRollup, goalColor, goalStatus, monthTransactions, type GoalStatus,
} from "@/lib/aggregates";
import {
  currentMonthKey, daysInMonth, formatMoney, formatPct, monthLabelLong, shiftMonth,
} from "@/lib/utils";

export function GoalsScreen({
  initialGoals,
  transactions,
}: {
  initialGoals: CategoryGoal[];
  transactions: Transaction[];
}) {
  const { month } = useMonthParam();
  const [goals, setGoals] = useState(initialGoals);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const monthTx = useMemo(() => monthTransactions(transactions, month), [transactions, month]);
  const rows = useMemo(
    () => goals.map((g) => goalStatus(g, monthTx, month)).sort((a, b) => b.goal.monthlyCap - a.goal.monthlyCap),
    [goals, monthTx, month]
  );

  const budgeted = goals.reduce((s, g) => s + g.monthlyCap, 0);
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  const onTrack = rows.filter((r) => r.state === "on_track").length;

  // Expected spend by this point in the month, if you were pacing evenly.
  const isCurrent = month === currentMonthKey();
  const elapsed = isCurrent ? new Date().getDate() : daysInMonth(month);
  const pace = budgeted * (elapsed / daysInMonth(month));

  const suggestions = useMemo(() => buildSuggestions(rows, transactions, month), [rows, transactions, month]);
  const patterns = useMemo(() => buildPatterns(transactions, month), [transactions, month]);

  async function saveCap(category: TransactionCategory, value: number) {
    setBusy(true);
    try {
      const res = await fetch("/api/goals", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, monthlyCap: value }),
      });
      const data = await res.json();
      if (res.ok) setGoals(data.goals as CategoryGoal[]);
    } finally {
      setBusy(false);
      setEditing(null);
      setAdding(false);
    }
  }

  async function removeCap(category: TransactionCategory) {
    setBusy(true);
    try {
      const res = await fetch(`/api/goals?category=${category}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) setGoals(data.goals as CategoryGoal[]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3.5">
      <AutoGrid min={200}>
        <Kpi label="Budgeted" amount={budgeted} />
        <Kpi
          label="Spent"
          amount={spent}
          note={
            budgeted === 0
              ? undefined
              : spent > pace
                ? `${formatMoney(spent - pace, { cents: false })} ahead of pace`
                : `${formatMoney(pace - spent, { cents: false })} behind pace`
          }
          noteTone={spent > pace ? "warn" : "em"}
        />
        <KpiText label="On track" value={`${onTrack} of ${rows.length}`} />
        <KpiText
          label="Left to spend"
          value={formatMoney(Math.max(0, budgeted - spent), { cents: false })}
          tone={budgeted === 0 ? undefined : budgeted - spent < 0 ? "bad" : "em"}
        />
      </AutoGrid>

      <AutoGrid min={300} style={{ gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", alignItems: "start" }}>
        <Card>
          <CardHeader title="Category caps" right={<Eyebrow>{monthLabelLong(month)}</Eyebrow>} />

          {rows.length === 0 && !adding && (
            <div className="mt-3">
              <EmptyState
                title="No caps yet"
                body="Set a monthly limit on a category and mFinity will track spend against it, project where you'll land, and flag it before you go over."
                action={<Button variant="primary" onClick={() => setAdding(true)}>Add a category cap</Button>}
              />
            </div>
          )}

          <div className="mt-3 flex flex-col gap-4">
            {rows.map((r) => (
              <div key={r.goal.id}>
                <div className="flex items-center gap-2.5">
                  <CategoryChip category={r.goal.category} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
                      {CATEGORY_CONFIG[r.goal.category].label}
                    </div>
                    <div className="text-[10.5px]" style={{ color: "var(--ink3)" }}>
                      {r.goal.note ?? `${monthTx.filter((t) => t.type === "debit" && t.category === r.goal.category).length} transactions`}
                    </div>
                  </div>

                  <Pill tone={r.state === "over" ? "bad" : r.state === "at_risk" ? "warn" : "em"} filled>
                    {r.state === "over"
                      ? `Over by ${formatMoney(r.spent - r.goal.monthlyCap, { cents: false })}`
                      : r.state === "at_risk"
                        ? "At risk"
                        : "On track"}
                  </Pill>

                  {editing === r.goal.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <input
                        autoFocus
                        type="number"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && Number(draft) > 0) saveCap(r.goal.category, Number(draft));
                          if (e.key === "Escape") setEditing(null);
                        }}
                        className="mf-num w-[84px] rounded-md px-2 py-1 text-[12px] outline-none"
                        style={{ background: "var(--panel2)", border: "1px solid var(--em)", color: "var(--ink)" }}
                      />
                      <button
                        onClick={() => Number(draft) > 0 && saveCap(r.goal.category, Number(draft))}
                        aria-label="Save cap"
                        disabled={busy}
                        className="rounded-md p-1.5"
                        style={{ color: "var(--em)", border: "1px solid var(--line)" }}
                      >
                        <Check style={{ width: 12, height: 12 }} />
                      </button>
                      <button
                        onClick={() => setEditing(null)}
                        aria-label="Cancel"
                        className="rounded-md p-1.5"
                        style={{ color: "var(--ink3)", border: "1px solid var(--line)" }}
                      >
                        <X style={{ width: 12, height: 12 }} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setEditing(r.goal.id); setDraft(String(r.goal.monthlyCap)); }}
                      className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1"
                      style={{ background: "var(--panel2)", border: "1px solid var(--line)" }}
                      aria-label={`Edit ${CATEGORY_CONFIG[r.goal.category].label} cap`}
                    >
                      <Mono className="text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                        {formatMoney(r.goal.monthlyCap, { cents: false })}
                      </Mono>
                      <Pencil style={{ width: 11, height: 11, color: "var(--ink3)" }} />
                    </button>
                  )}
                </div>

                <ProgressBar
                  value={r.pct}
                  height={8}
                  color={goalColor(r.state)}
                  marker={isCurrent && r.projectedPct > r.pct ? Math.min(100, r.projectedPct) : undefined}
                  markerColor="var(--ink)"
                  className="mt-2"
                />

                <div className="mt-1.5 flex items-center gap-2">
                  <Mono className="text-[10.5px]" style={{ color: "var(--ink3)" }}>
                    spent {formatMoney(r.spent, { cents: false })}
                    {isCurrent ? ` · projected ${formatMoney(r.projected, { cents: false })}` : ""}
                    {" · "}
                    {r.left >= 0
                      ? `${formatMoney(r.left, { cents: false })} left`
                      : `${formatMoney(-r.left, { cents: false })} over`}
                  </Mono>
                  <button
                    onClick={() => removeCap(r.goal.category)}
                    disabled={busy}
                    className="ml-auto text-[10.5px]"
                    style={{ color: "var(--ink3)" }}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>

          {adding ? (
            <AddCap
              existing={goals.map((g) => g.category)}
              onCancel={() => setAdding(false)}
              onSave={saveCap}
              busy={busy}
            />
          ) : (
            rows.length > 0 && (
              <div className="mt-4">
                <Button onClick={() => setAdding(true)}>
                  <Plus style={{ width: 13, height: 13 }} /> Add a category cap
                </Button>
              </div>
            )
          )}
        </Card>

        <div className="flex flex-col gap-3.5">
          <Card accent>
            <CardHeader title="Suggested adjustments" />
            <div className="mt-3 flex flex-col gap-3.5">
              {suggestions.length === 0 && (
                <p className="text-[12px] leading-[1.55]" style={{ color: "var(--ink2)" }}>
                  Nothing to suggest yet. Suggestions appear once a cap has a few months of history
                  behind it.
                </p>
              )}
              {suggestions.map((s) => (
                <div key={s.category}>
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
                      {CATEGORY_CONFIG[s.category].label}
                    </span>
                    <Mono
                      className="ml-auto text-[12px] font-semibold"
                      style={{ color: s.delta > 0 ? "var(--warn)" : "var(--em)" }}
                    >
                      {formatMoney(s.delta, { signed: true, cents: false })}
                    </Mono>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-[1.5]" style={{ color: "var(--ink2)" }}>
                    {s.reason}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => saveCap(s.category, s.suggestedCap)}>
                      Apply
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[10.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
              Computed from your own spending history. Chanakya will write these once a model is connected.
            </p>
          </Card>

          <Card>
            <CardHeader title="Pattern watch" />
            <div className="mt-3 flex flex-col gap-2.5">
              {patterns.length === 0 && (
                <p className="text-[12px]" style={{ color: "var(--ink3)" }}>
                  Not enough history yet to spot patterns.
                </p>
              )}
              {patterns.map((p, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="mt-0.5 shrink-0">{p.icon}</span>
                  <span className="text-[12px] leading-[1.5]" style={{ color: "var(--ink2)" }}>{p.text}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </AutoGrid>
    </div>
  );
}

function AddCap({
  existing, onCancel, onSave, busy,
}: {
  existing: TransactionCategory[];
  onCancel: () => void;
  onSave: (c: TransactionCategory, v: number) => void;
  busy: boolean;
}) {
  const options = (Object.keys(CATEGORY_CONFIG) as TransactionCategory[]).filter((c) => !existing.includes(c));
  const [category, setCategory] = useState<TransactionCategory>(options[0] ?? "other");
  const [cap, setCap] = useState("");

  if (options.length === 0) {
    return (
      <p className="mt-4 text-[11.5px]" style={{ color: "var(--ink3)" }}>
        Every category already has a cap.
      </p>
    );
  }

  return (
    <div className="mt-4 flex flex-wrap items-end gap-2.5 rounded-[10px] p-3" style={{ background: "var(--panel2)" }}>
      <label className="flex flex-col gap-1">
        <Eyebrow>Category</Eyebrow>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as TransactionCategory)}
          className="rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
          style={{ background: "var(--panel)", border: "1px solid var(--line)", color: "var(--ink)" }}
        >
          {options.map((c) => <option key={c} value={c}>{CATEGORY_CONFIG[c].label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <Eyebrow>Monthly cap</Eyebrow>
        <input
          type="number"
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          placeholder="400"
          className="mf-num w-[110px] rounded-lg px-2.5 py-2 text-[12.5px] outline-none"
          style={{ background: "var(--panel)", border: "1px solid var(--line)", color: "var(--ink)" }}
        />
      </label>
      <Button variant="primary" disabled={busy || !(Number(cap) > 0)} onClick={() => onSave(category, Number(cap))}>
        Save cap
      </Button>
      <Button onClick={onCancel}>Cancel</Button>
    </div>
  );
}

function Kpi({
  label, amount, note, noteTone,
}: {
  label: string;
  amount: number;
  note?: string;
  noteTone?: "warn" | "em";
}) {
  return (
    <Card>
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-2"><Figure amount={amount} size="kpi" sign={false} /></div>
      {note && (
        <p className="mt-1 text-[10.5px]" style={{ color: noteTone === "warn" ? "var(--warn)" : "var(--em)" }}>
          {note}
        </p>
      )}
    </Card>
  );
}

function KpiText({ label, value, tone }: { label: string; value: string; tone?: "em" | "bad" }) {
  return (
    <Card>
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-2">
        <Mono
          className="text-[clamp(17px,1.55vw,24px)] font-semibold tracking-[-0.03em]"
          style={{ color: tone === "bad" ? "var(--bad)" : tone === "em" ? "var(--em)" : "var(--ink)" }}
        >
          {value}
        </Mono>
      </div>
    </Card>
  );
}

// ── Rule-based content (replaced by Chanakya once a model is connected) ──────

interface Suggestion {
  category: TransactionCategory;
  delta: number;
  suggestedCap: number;
  reason: string;
}

/** Caps that consistently miss reality in the same direction are worth moving. */
function buildSuggestions(rows: GoalStatus[], transactions: Transaction[], month: string): Suggestion[] {
  const out: Suggestion[] = [];

  for (const r of rows) {
    const history = [1, 2, 3]
      .map((i) => shiftMonth(month, -i))
      .map((m) =>
        monthTransactions(transactions, m)
          .filter((t) => t.type === "debit" && t.category === r.goal.category)
          .reduce((s, t) => s + t.amount, 0)
      )
      .filter((v) => v > 0);

    if (history.length < 2) continue;

    const avg = history.reduce((s, v) => s + v, 0) / history.length;
    const cap = r.goal.monthlyCap;

    if (avg > cap * 1.15) {
      const suggested = Math.ceil(avg / 10) * 10;
      out.push({
        category: r.goal.category,
        delta: suggested - cap,
        suggestedCap: suggested,
        reason: `You've averaged ${formatMoney(avg, { cents: false })} over the last ${history.length} months — ${formatPct(((avg - cap) / cap) * 100, 0)} above this cap.`,
      });
    } else if (avg < cap * 0.7) {
      const suggested = Math.ceil((avg * 1.1) / 10) * 10;
      out.push({
        category: r.goal.category,
        delta: suggested - cap,
        suggestedCap: suggested,
        reason: `You've averaged only ${formatMoney(avg, { cents: false })} here. Tightening the cap frees ${formatMoney(cap - suggested, { cents: false })} for other categories.`,
      });
    }
  }

  return out.slice(0, 3);
}

function buildPatterns(transactions: Transaction[], month: string) {
  const current = categoryRollup(monthTransactions(transactions, month));
  const prior = new Map(categoryRollup(monthTransactions(transactions, shiftMonth(month, -1))).map((r) => [r.category, r.amount]));
  const out: { icon: React.ReactNode; text: string }[] = [];

  const movers = current
    .map((c) => ({ ...c, prev: prior.get(c.category) ?? 0 }))
    .filter((c) => c.prev > 0)
    .map((c) => ({ ...c, change: ((c.amount - c.prev) / c.prev) * 100 }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

  const up = movers.find((m) => m.change > 15);
  if (up) {
    out.push({
      icon: <TrendingUp style={{ width: 13, height: 13, color: "var(--warn)" }} />,
      text: `${CATEGORY_CONFIG[up.category].label} is up ${formatPct(up.change, 0)} on last month, at ${formatMoney(up.amount, { cents: false })}.`,
    });
  }

  const down = movers.find((m) => m.change < -15);
  if (down) {
    out.push({
      icon: <TrendingDown style={{ width: 13, height: 13, color: "var(--em)" }} />,
      text: `${CATEGORY_CONFIG[down.category].label} is down ${formatPct(Math.abs(down.change), 0)}, at ${formatMoney(down.amount, { cents: false })}.`,
    });
  }

  const merchants = new Map<string, number>();
  for (const t of monthTransactions(transactions, month)) {
    if (t.type !== "debit") continue;
    merchants.set(t.description, (merchants.get(t.description) ?? 0) + 1);
  }
  const frequent = [...merchants.entries()].sort((a, b) => b[1] - a[1])[0];
  if (frequent && frequent[1] >= 4) {
    out.push({
      icon: <CircleAlert style={{ width: 13, height: 13, color: "var(--ink3)" }} />,
      text: `${frequent[0]} appeared ${frequent[1]} times this month — your most frequent merchant.`,
    });
  }

  return out;
}
