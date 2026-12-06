"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, Clock, CircleAlert, Repeat2, Sparkles, Upload,
  Landmark, CreditCard, PiggyBank, BriefcaseBusiness,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type {
  Account, AccountType, BalanceSnapshot, CategoryGoal, InvestmentHolding, Transaction,
} from "@/lib/types";
import { CATEGORY_CONFIG } from "@/lib/types";
import type { RecurringGroup } from "@/lib/store";
import { Card, CardHeader, Eyebrow, AutoGrid } from "@/components/ui/card";
import { Figure, Mono, DeltaPill } from "@/components/ui/figures";
import { ProgressBar, Button, EmptyState, Swatch } from "@/components/ui/bits";
import { IconChip, CategoryChip } from "@/components/ui/icon-chip";
import { PairedBars, Sparkline } from "@/components/ui/charts";
import { useChanakya } from "@/components/chanakya-provider";
import {
  attentionItems, cashOnHand, cardDebt, invested, netWorth, netWorthSeries,
  seriesDelta, monthlyTrend, monthTransactions, goalStatus, goalColor, utilisation,
} from "@/lib/aggregates";
import {
  formatMoney, formatPct, currentMonthKey, daysUntil,
} from "@/lib/utils";

const TYPE_ICON: Record<AccountType, LucideIcon> = {
  chequing: Landmark, savings: PiggyBank, credit_card: CreditCard, investment: BriefcaseBusiness,
};

const TYPE_LABEL: Record<AccountType, string> = {
  chequing: "Chequing", savings: "Savings", credit_card: "Credit card", investment: "Investment",
};

export function OverviewScreen({
  accounts, holdings, transactions, snapshots, recurring, goals,
}: {
  accounts: Account[];
  holdings: InvestmentHolding[];
  transactions: Transaction[];
  snapshots: BalanceSnapshot[];
  recurring: RecurringGroup[];
  goals: CategoryGoal[];
}) {
  const { openDock } = useChanakya();
  const month = currentMonthKey();

  const total = netWorth(accounts, holdings);
  const cash = cashOnHand(accounts);
  const debt = cardDebt(accounts);
  const investedTotal = invested(holdings, accounts);

  const series = useMemo(
    () => netWorthSeries(snapshots, accounts, holdings, 30),
    [snapshots, accounts, holdings]
  );
  const delta = seriesDelta(series);

  const trend = useMemo(() => monthlyTrend(transactions, month, 12), [transactions, month]);
  const monthTx = useMemo(() => monthTransactions(transactions, month), [transactions, month]);

  const goalRows = useMemo(
    () => goals.map((g) => goalStatus(g, monthTx, month)),
    [goals, monthTx, month]
  );

  const attention = useMemo(
    () => attentionItems(accounts, transactions, goalRows),
    [accounts, transactions, goalRows]
  );

  const upcoming = useMemo(() => {
    return recurring
      .map((r) => ({ ...r, days: daysUntil(r.nextExpected) }))
      .filter((r) => r.days >= 0 && r.days <= 30)
      .sort((a, b) => a.days - b.days)
      .slice(0, 6);
  }, [recurring]);

  if (accounts.length === 0 && transactions.length === 0) {
    return (
      <EmptyState
        icon={<IconChip icon={Upload} size={44} radius={12} color="var(--ink3)" />}
        title="Nothing here yet"
        body="Import a bank or credit-card statement and mFinity will build your accounts, categorise the transactions and start tracking net worth."
        action={<Link href="/import"><Button variant="primary">Import a statement</Button></Link>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {/* Hero row */}
      <AutoGrid min={300}>
        <Card accent={false} className="overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "var(--sheen)" }} />
          <div className="relative">
            <div className="flex items-center gap-2.5">
              <Eyebrow>Net worth</Eyebrow>
              {series.length >= 2 && <DeltaPill pct={delta.pct} suffix="30D" />}
            </div>

            <div className="mt-2 flex flex-wrap items-baseline gap-3">
              <Figure amount={total} size="hero" />
              {series.length >= 2 && delta.absolute !== 0 && (
                <span
                  className="mf-num inline-flex items-center gap-1 text-[13px] font-semibold"
                  style={{ color: delta.absolute >= 0 ? "var(--em)" : "var(--bad)" }}
                >
                  <ArrowUpRight
                    style={{
                      width: 14, height: 14,
                      transform: delta.absolute >= 0 ? undefined : "rotate(90deg)",
                    }}
                  />
                  {formatMoney(delta.absolute, { signed: true })}
                </span>
              )}
            </div>

            {series.length >= 2 ? (
              <div className="mt-3">
                <Sparkline points={series.map((s) => s.value)} />
              </div>
            ) : (
              <p className="mt-3 text-[11px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
                Net-worth history builds up as you import statements — the trend line appears once
                there are at least two balance points.
              </p>
            )}

            <div className="mt-4 grid gap-0" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(110px,1fr))" }}>
              <Footer label="Cash" amount={cash} />
              <Footer label="Card debt" amount={-debt} tone="bad" divider />
              <Footer label="Invested" amount={investedTotal} divider />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader step="01" title="Needs your attention" count={attention.length || undefined} />
          <div className="mt-3 flex flex-col gap-3">
            {attention.length === 0 && (
              <p className="text-[12px]" style={{ color: "var(--ink3)" }}>
                Nothing outstanding. Payment dates and low-confidence categories show up here.
              </p>
            )}
            {attention.slice(0, 4).map((item, i) => (
              <div key={`${item.kind}-${i}`} className="flex items-start gap-2.5">
                <IconChip
                  icon={item.kind === "needs_review" ? Sparkles : item.kind === "over_budget" ? CircleAlert : Clock}
                  size={26}
                  color={item.tone === "bad" ? "#ef4444" : "#f59e0b"}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
                    {item.title}
                  </div>
                  <div className="truncate text-[11.5px]" style={{ color: "var(--ink2)" }}>{item.body}</div>
                </div>
                {item.amount !== undefined && (
                  <Mono className="shrink-0 text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                    {formatMoney(item.amount, { cents: false })}
                  </Mono>
                )}
              </div>
            ))}
          </div>
          <Link href="/accounts" className="mt-4 block">
            <Button className="w-full">
              Open accounts <ArrowRight style={{ width: 13, height: 13 }} />
            </Button>
          </Link>
        </Card>
      </AutoGrid>

      {/* Accounts strip */}
      {accounts.length > 0 && (
        <Card padded={false}>
          <div className="px-4 pt-3.5">
            <CardHeader step="02" title="Accounts" />
          </div>
          <div className="mt-2 flex overflow-x-auto">
            {accounts.map((a, i) => {
              const isCard = a.type === "credit_card";
              const util = utilisation(a);
              const due = a.paymentDueDate ? daysUntil(a.paymentDueDate) : null;
              return (
                <Link
                  key={a.id}
                  href={`/accounts/${a.id}`}
                  className="min-w-[190px] flex-1 p-4 transition-colors duration-150 hover:bg-[var(--panel2)]"
                  style={{ borderLeft: i === 0 ? undefined : "1px solid var(--line)" }}
                >
                  <div className="flex items-center gap-2">
                    <Eyebrow>{TYPE_LABEL[a.type]}</Eyebrow>
                    <IconChip icon={TYPE_ICON[a.type]} size={20} radius={6} color={isCard ? "#f59e0b" : "#10b981"} className="ml-auto" />
                  </div>
                  <div className="mt-2 truncate text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
                    {a.name}
                  </div>
                  <div className="mt-1">
                    <Figure
                      amount={isCard ? -Math.abs(a.balance) : a.balance}
                      size="balance"
                      tone={isCard ? "bad" : "ink"}
                    />
                  </div>
                  {util !== null && (
                    <ProgressBar
                      value={util}
                      height={3}
                      color={util > 30 ? "var(--warn)" : "var(--em)"}
                      className="mt-2"
                    />
                  )}
                  <p className="mt-1.5 truncate text-[10.5px]" style={{ color: "var(--ink3)" }}>
                    {due !== null && due >= 0 ? `due in ${due}d` : a.balanceDate ? `as of ${a.balanceDate.slice(5)}` : "—"}
                    {util !== null ? ` · ${formatPct(util, 0)} used` : ""}
                  </p>
                </Link>
              );
            })}
          </div>
        </Card>
      )}

      {/* Assistant + trend */}
      <AutoGrid min={300}>
        <Card accent>
          <CardHeader step="03" title="Chanakya" icon={<Sparkles style={{ width: 14, height: 14, color: "var(--em)" }} />} />
          <p className="mt-3 text-[12.5px] leading-[1.55]" style={{ color: "var(--ink2)" }}>
            Written insights about your spending — what moved, what to watch, what it means for the
            months ahead — arrive here once a model endpoint and key are connected.
          </p>
          <p className="mt-2.5 text-[11.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
            Everything else on this screen is computed from your own rows, so the numbers are real today.
          </p>
          <div className="mt-3.5">
            <Button variant="ghost" onClick={() => openDock()}>
              <Sparkles style={{ width: 13, height: 13 }} /> Open the assistant
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader
            step="04"
            title="Income vs spend"
            right={
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5 text-[10.5px]" style={{ color: "var(--ink3)" }}>
                  <Swatch color="var(--em)" size={8} /> income
                </span>
                <span className="flex items-center gap-1.5 text-[10.5px]" style={{ color: "var(--ink3)" }}>
                  <Swatch color="var(--ink3)" size={8} /> spend
                </span>
              </div>
            }
          />
          <div className="mt-4">
            <PairedBars rows={trend} highlight={month} />
          </div>
        </Card>
      </AutoGrid>

      {/* Goals + recurring */}
      <AutoGrid min={300}>
        <Card>
          <CardHeader
            step="05"
            title="Category goals"
            right={
              <Link href="/goals" className="text-[11.5px] font-semibold" style={{ color: "var(--em)" }}>
                Manage
              </Link>
            }
          />
          <div className="mt-3 flex flex-col gap-3">
            {goalRows.length === 0 && (
              <p className="text-[12px]" style={{ color: "var(--ink3)" }}>
                No caps set. Add one on the Goals screen to track a category against a monthly budget.
              </p>
            )}
            {goalRows.slice(0, 5).map((g) => (
              <div key={g.goal.id} className="flex items-center gap-2.5">
                <CategoryChip category={g.goal.category} size={26} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="truncate text-[12px]" style={{ color: "var(--ink)" }}>
                      {CATEGORY_CONFIG[g.goal.category].label}
                    </span>
                    <Mono className="ml-auto shrink-0 text-[11px]" style={{ color: "var(--ink3)" }}>
                      {formatMoney(g.spent, { cents: false })} / {formatMoney(g.goal.monthlyCap, { cents: false })}
                    </Mono>
                  </div>
                  <ProgressBar value={g.pct} height={5} color={goalColor(g.state)} className="mt-1.5" />
                </div>
                <Mono className="w-[40px] shrink-0 text-right text-[11.5px] font-semibold" style={{ color: goalColor(g.state) }}>
                  {formatPct(g.pct, 0)}
                </Mono>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader step="06" title="Recurring · next 30 days" icon={<Repeat2 style={{ width: 14, height: 14, color: "#6366f1" }} />} />
          <div className="mt-3 flex flex-col gap-2.5">
            {upcoming.length === 0 && (
              <p className="text-[12px]" style={{ color: "var(--ink3)" }}>
                Nothing recurring is expected in the next 30 days.
              </p>
            )}
            {upcoming.map((r) => (
              <div key={`${r.description}-${r.amount}`} className="flex items-center gap-2.5">
                <CategoryChip category={r.category as keyof typeof CATEGORY_CONFIG} size={26} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px]" style={{ color: "var(--ink)" }}>{r.description}</div>
                  <div className="text-[10.5px]" style={{ color: "var(--ink3)" }}>
                    {r.pattern} · {r.days === 0 ? "today" : `in ${r.days}d`}
                  </div>
                </div>
                <Mono
                  className="shrink-0 text-[12px] font-semibold"
                  style={{ color: r.type === "credit" ? "var(--em)" : "var(--ink)" }}
                >
                  {formatMoney(r.type === "credit" ? r.amount : -r.amount)}
                </Mono>
              </div>
            ))}
          </div>
        </Card>
      </AutoGrid>
    </div>
  );
}

function Footer({
  label, amount, tone, divider,
}: {
  label: string;
  amount: number;
  tone?: "bad";
  divider?: boolean;
}) {
  return (
    <div className="px-2.5 py-1 first:pl-0" style={{ borderLeft: divider ? "1px solid var(--line)" : undefined }}>
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-1">
        <Mono
          className="text-[13px] font-semibold sm:text-[14px]"
          style={{ color: tone === "bad" ? "var(--bad)" : "var(--ink)" }}
        >
          {formatMoney(amount)}
        </Mono>
      </div>
    </div>
  );
}
