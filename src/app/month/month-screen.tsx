"use client";

import { useMemo } from "react";
import { CheckCheck, CircleAlert, TrendingUp } from "lucide-react";
import type { Transaction } from "@/lib/types";
import { Card, CardHeader, Eyebrow, AutoGrid } from "@/components/ui/card";
import { Figure, Mono } from "@/components/ui/figures";
import { ProgressBar, StackedBar, Swatch, EmptyState } from "@/components/ui/bits";
import { CategoryChip } from "@/components/ui/icon-chip";
import { DivergingFlow } from "@/components/ui/charts";
import { useMonthParam } from "@/lib/use-month-param";
import {
  categoryDeltas, categoryRollup, dailyFlow, hotDayThreshold, incomeSources,
  monthTransactions, spendByAccount, summarise,
} from "@/lib/aggregates";
import { formatMoney, formatPct, monthLabelLong, monthLabelShort, shiftMonth } from "@/lib/utils";
import { CATEGORY_CONFIG } from "@/lib/types";

const ACCOUNT_COLORS = ["#10b981", "#0ea5e9", "#6366f1", "#f59e0b", "#a855f7", "#ec4899"];

export function MonthScreen({ transactions }: { transactions: Transaction[] }) {
  const { month } = useMonthParam();

  const rows = useMemo(() => monthTransactions(transactions, month), [transactions, month]);
  const summary = useMemo(() => summarise(rows), [rows]);
  const prev = useMemo(() => summarise(monthTransactions(transactions, shiftMonth(month, -1))), [transactions, month]);
  const flow = useMemo(() => dailyFlow(transactions, month), [transactions, month]);
  const hotSpend = useMemo(() => hotDayThreshold(flow.map((f) => f.spend)), [flow]);
  const byAccount = useMemo(() => spendByAccount(rows), [rows]);
  const categories = useMemo(() => categoryRollup(rows), [rows]);
  const deltas = useMemo(() => categoryDeltas(transactions, month), [transactions, month]);
  const income = useMemo(() => incomeSources(rows), [rows]);

  const spendDelta = prev.spend === 0 ? null : ((summary.spend - prev.spend) / prev.spend) * 100;

  if (rows.length === 0) {
    return (
      <EmptyState
        title={`Nothing in ${monthLabelLong(month)}`}
        body="No transactions were imported for this month. Use the month picker in the header to look at another period."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {/* KPI strip */}
      <Card padded={false}>
        <AutoGrid min={185} gap={0}>
          <KpiCell label="Income" amount={summary.income} tone={summary.income > 0 ? "em" : undefined} />
          <KpiCell
            label="Spend"
            amount={summary.spend}
            note={
              spendDelta === null
                ? undefined
                : `${formatPct(spendDelta, 0, true)} vs ${monthLabelLong(shiftMonth(month, -1)).split(" ")[0]}`
            }
            noteTone={spendDelta !== null && spendDelta > 0 ? "warn" : "em"}
          />
          <KpiCell label="Net" amount={summary.net} tone={summary.net >= 0 ? "em" : "bad"} signed />
          <KpiCell label="Fixed costs" amount={summary.fixed} note="recurring debits" />
          <KpiCell label="Discretionary" amount={summary.discretionary} last />
        </AutoGrid>
      </Card>

      {/* Daily flow + spend by account */}
      <AutoGrid min={300}>
        <Card>
          <CardHeader
            title="Daily flow"
            right={
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5 text-[10.5px]" style={{ color: "var(--ink3)" }}>
                  <Swatch color="var(--em)" size={8} /> in
                </span>
                <span className="flex items-center gap-1.5 text-[10.5px]" style={{ color: "var(--ink3)" }}>
                  <Swatch color="var(--ink3)" size={8} /> out
                </span>
              </div>
            }
          />
          <div className="mt-4">
            <DivergingFlow
              rows={flow}
              hotSpend={hotSpend}
              labels={(() => {
                const m = monthLabelShort(month).split(" ")[0];
                return [`${m} 1`, `${m} 10`, `${m} 20`, `${m} ${flow.length}`];
              })()}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Spend by account" />
          <div className="mt-4">
            <StackedBar
              segments={byAccount.map((a, i) => ({
                label: a.name,
                value: a.amount,
                color: ACCOUNT_COLORS[i % ACCOUNT_COLORS.length],
              }))}
            />
          </div>
          <div className="mt-3.5 flex flex-col gap-2">
            {byAccount.map((a, i) => (
              <div key={a.name} className="flex items-center gap-2.5">
                <Swatch color={ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]} />
                <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: "var(--ink2)" }}>
                  {a.name}
                </span>
                <Mono className="shrink-0 text-[11px]" style={{ color: "var(--ink3)" }}>
                  {formatPct(a.pct, 0)}
                </Mono>
                <Mono className="w-[84px] shrink-0 text-right text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                  {formatMoney(a.amount, { cents: false })}
                </Mono>
              </div>
            ))}
          </div>
        </Card>
      </AutoGrid>

      {/* Three columns */}
      <AutoGrid min={300}>
        <Card>
          <CardHeader title="Categories" right={<Eyebrow>vs 3-mo avg</Eyebrow>} />
          <div className="mt-3 flex flex-col gap-2.5">
            {categories.map((c) => {
              const delta = deltas.get(c.category) ?? null;
              const tone =
                delta === null || Math.abs(delta) <= 8
                  ? "var(--ink3)"
                  : delta > 8
                    ? "var(--warn)"
                    : "var(--em)";
              return (
                <div key={c.category} className="flex items-center gap-2.5">
                  <CategoryChip category={c.category} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px]" style={{ color: "var(--ink)" }}>
                      {CATEGORY_CONFIG[c.category].label}
                    </div>
                    <ProgressBar
                      value={c.pct}
                      height={3}
                      color={CATEGORY_CONFIG[c.category].color}
                      className="mt-1"
                    />
                  </div>
                  <Mono className="w-[36px] shrink-0 text-right text-[11px]" style={{ color: tone }}>
                    {delta === null || Math.abs(delta) <= 8 ? "—" : formatPct(delta, 0, true)}
                  </Mono>
                  <Mono className="w-[74px] shrink-0 text-right text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                    {formatMoney(c.amount, { cents: false })}
                  </Mono>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <CardHeader title="Income sources" />
          <div className="mt-3 flex flex-col gap-3">
            {income.length === 0 && (
              <p className="text-[11.5px]" style={{ color: "var(--ink3)" }}>No income recorded this month.</p>
            )}
            {income.slice(0, 6).map((s) => (
              <div key={s.name}>
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: "var(--ink)" }}>
                    {s.name}
                  </span>
                  <Mono className="shrink-0 text-[12px] font-semibold" style={{ color: "var(--em)" }}>
                    {formatMoney(s.amount)}
                  </Mono>
                </div>
                <ProgressBar value={s.pct} height={3} className="mt-1.5" />
                <p className="mt-1 text-[10.5px]" style={{ color: "var(--ink3)" }}>
                  {s.count} deposit{s.count === 1 ? "" : "s"} · {formatPct(s.pct, 0)} of income
                </p>
              </div>
            ))}
          </div>
          {income.length > 0 && (
            <div className="mt-3.5 flex items-center gap-2 rounded-[10px] px-2.5 py-2" style={{ background: "var(--panel2)" }}>
              <CheckCheck style={{ width: 13, height: 13, color: "var(--em)" }} />
              <span className="text-[11px]" style={{ color: "var(--ink2)" }}>
                {formatMoney(summary.income)} received across {income.length} source{income.length === 1 ? "" : "s"}
              </span>
            </div>
          )}
        </Card>

        <Card accent>
          <CardHeader title="Monthly read" />
          <p className="mt-3 text-[13px] leading-[1.6]" style={{ color: "var(--ink2)" }}>
            You spent {formatMoney(summary.spend, { cents: false })} in {monthLabelLong(month)} against{" "}
            {formatMoney(summary.income, { cents: false })} of income, leaving{" "}
            <strong className="mf-num" style={{ color: summary.net >= 0 ? "var(--em)" : "var(--bad)" }}>
              {formatMoney(summary.net, { signed: true })}
            </strong>
            . Fixed costs took {formatMoney(summary.fixed, { cents: false })} of that.
          </p>
          <div className="mt-3.5 flex flex-col gap-2.5">
            <Note
              icon={<TrendingUp style={{ width: 13, height: 13, color: "var(--em)" }} />}
              text={`Largest category was ${CATEGORY_CONFIG[categories[0]?.category ?? "other"].label} at ${formatMoney(categories[0]?.amount ?? 0, { cents: false })}.`}
            />
            {spendDelta !== null && (
              <Note
                icon={<CircleAlert style={{ width: 13, height: 13, color: spendDelta > 0 ? "var(--warn)" : "var(--em)" }} />}
                text={`Spending is ${formatPct(Math.abs(spendDelta), 0)} ${spendDelta > 0 ? "higher" : "lower"} than last month.`}
              />
            )}
            <Note
              icon={<CheckCheck style={{ width: 13, height: 13, color: "var(--ink3)" }} />}
              text={`${summary.count} transactions across ${byAccount.length} account${byAccount.length === 1 ? "" : "s"}.`}
            />
          </div>
          <p className="mt-3.5 text-[10.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
            Computed from your transactions. A written read from Chanakya arrives once a model is connected.
          </p>
        </Card>
      </AutoGrid>
    </div>
  );
}

function KpiCell({
  label, amount, tone, note, noteTone, signed, last,
}: {
  label: string;
  amount: number;
  tone?: "em" | "bad";
  note?: string;
  noteTone?: "warn" | "em";
  signed?: boolean;
  last?: boolean;
}) {
  return (
    <div className="p-4" style={{ borderRight: last ? undefined : "1px solid var(--line)" }}>
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-2">
        <Figure amount={amount} size="kpi" tone={tone ?? "ink"} signed={signed} sign={signed || amount < 0} />
      </div>
      {note && (
        <p className="mt-1 text-[10.5px]" style={{ color: noteTone === "warn" ? "var(--warn)" : "var(--ink3)" }}>
          {note}
        </p>
      )}
    </div>
  );
}

function Note({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="text-[12px] leading-[1.5]" style={{ color: "var(--ink2)" }}>{text}</span>
    </div>
  );
}
