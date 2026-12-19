"use client";

import Link from "next/link";
import {
  Landmark, CreditCard, PiggyBank, BriefcaseBusiness, Clock, ArrowRight, Upload,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Account, AccountType, InvestmentHolding, Transaction } from "@/lib/types";
import { Card, Eyebrow, AutoGrid } from "@/components/ui/card";
import { Figure, Mono } from "@/components/ui/figures";
import { ProgressBar, Button, EmptyState } from "@/components/ui/bits";
import { IconChip } from "@/components/ui/icon-chip";
import { amountDue, cashOnHand, cardDebt, invested, lastActivity, utilisation } from "@/lib/aggregates";
import { daysUntil, formatMoney, formatPct, monthLabelLong, getMonthKey } from "@/lib/utils";

const TYPE_ICON: Record<AccountType, LucideIcon> = {
  chequing: Landmark,
  savings: PiggyBank,
  credit_card: CreditCard,
  investment: BriefcaseBusiness,
};

const TYPE_LABEL: Record<AccountType, string> = {
  chequing: "Chequing",
  savings: "Savings",
  credit_card: "Credit card",
  investment: "Investment",
};

const GROUPS: { label: string; types: AccountType[] }[] = [
  { label: "Cash", types: ["chequing", "savings"] },
  { label: "Credit cards", types: ["credit_card"] },
  { label: "Investments", types: ["investment"] },
];

export function AccountsScreen({
  accounts,
  holdings,
  transactions,
}: {
  accounts: Account[];
  holdings: InvestmentHolding[];
  transactions: Transaction[];
}) {
  const cash = cashOnHand(accounts);
  const debt = cardDebt(accounts);
  const investedTotal = invested(holdings, accounts);

  const dueSoon = accounts
    .filter((a) => a.type === "credit_card" && a.paymentDueDate)
    .filter((a) => {
      const d = daysUntil(a.paymentDueDate!);
      return d >= 0 && d <= 14;
    })
    .reduce((s, a) => s + amountDue(a), 0);

  if (accounts.length === 0) {
    return (
      <EmptyState
        icon={<IconChip icon={Landmark} size={44} radius={12} color="var(--ink3)" />}
        title="No accounts yet"
        body="Import a statement and mFinity will create the account, categorise the transactions and start tracking the balance."
        action={
          <Link href="/import">
            <Button variant="primary">Import a statement</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {/* KPI row */}
      <AutoGrid min={200}>
        <Kpi label="Cash on hand" amount={cash} />
        <Kpi label="Owing on cards" amount={debt} tone="bad" />
        <Kpi label="Invested" amount={investedTotal} />
        <Kpi label="Due in 14 days" amount={dueSoon} tone={dueSoon > 0 ? "warn" : undefined} bordered={dueSoon > 0} />
      </AutoGrid>

      {/* Groups */}
      {GROUPS.map((group) => {
        const rows = accounts.filter((a) => group.types.includes(a.type));
        if (rows.length === 0) return null;
        const total = rows.reduce((s, a) => s + (a.type === "credit_card" ? Math.abs(a.balance) : a.balance), 0);

        return (
          <section key={group.label} className="flex flex-col gap-2.5">
            <div className="flex items-center gap-3">
              <Eyebrow>{group.label}</Eyebrow>
              <Mono className="text-[12px] font-semibold" style={{ color: "var(--ink2)" }}>
                {formatMoney(total)}
              </Mono>
              <div className="h-px flex-1" style={{ background: "var(--line)" }} />
            </div>

            <AutoGrid min={300}>
              {rows.map((a) => (
                <AccountCard key={a.id} account={a} transactions={transactions} />
              ))}
            </AutoGrid>
          </section>
        );
      })}

      {/* Import CTA */}
      <Link href="/import" className="block">
        <div
          className="flex items-center justify-center gap-2 rounded-xl px-4 py-5 text-[12.5px] transition-colors duration-150"
          style={{ border: "1px dashed var(--line2)", color: "var(--ink2)" }}
        >
          <Upload style={{ width: 14, height: 14 }} />
          Add an account by importing a statement
        </div>
      </Link>
    </div>
  );
}

function Kpi({
  label,
  amount,
  tone,
  bordered,
}: {
  label: string;
  amount: number;
  tone?: "bad" | "warn";
  bordered?: boolean;
}) {
  return (
    <Card warn={bordered}>
      <Eyebrow tone={bordered ? "warn" : "ink3"}>{label}</Eyebrow>
      <div className="mt-2">
        <Figure amount={amount} size="kpi" tone={tone ?? "ink"} sign={false} />
      </div>
    </Card>
  );
}

function AccountCard({ account, transactions }: { account: Account; transactions: Transaction[] }) {
  const Icon = TYPE_ICON[account.type];
  const util = utilisation(account);
  const isCard = account.type === "credit_card";
  const due = account.paymentDueDate ? daysUntil(account.paymentDueDate) : null;

  const activity = lastActivity(account, transactions);

  return (
    <Link href={`/accounts/${account.id}`} className="block">
      <Card className="h-full transition-colors duration-150 hover:border-[var(--line2)]">
        <div className="flex items-start gap-3">
          <IconChip icon={Icon} size={34} radius={9} color={isCard ? "#f59e0b" : "#10b981"} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold" style={{ color: "var(--ink)" }}>
              {account.name}
            </div>
            <Mono className="text-[11px]" style={{ color: "var(--ink3)" }}>
              {[isCard ? account.cardName : undefined, account.mask && `•••• ${account.mask}`, TYPE_LABEL[account.type].toLowerCase()]
                .filter(Boolean).join(" · ")}
            </Mono>
          </div>
          <div className="shrink-0 text-right">
            <Figure
              amount={isCard ? Math.abs(account.balance) : account.balance}
              size="balance"
              tone={isCard ? "bad" : "ink"}
              sign={!isCard}
            />
            {isCard && account.creditLimit && (
              <div className="mf-num text-[10.5px]" style={{ color: "var(--ink3)" }}>
                of {formatMoney(account.creditLimit, { cents: false })} limit
              </div>
            )}
          </div>
        </div>

        {isCard && util !== null && (
          <div className="mt-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px]" style={{ color: "var(--ink3)" }}>Utilisation</span>
              <Mono className="text-[11px] font-semibold" style={{ color: util > 30 ? "var(--warn)" : "var(--ink2)" }}>
                {formatPct(util, 0)}
              </Mono>
            </div>
            <ProgressBar value={util} height={5} color={util > 30 ? "var(--warn)" : "var(--em)"} />
          </div>
        )}

        {isCard && due !== null && (
          <div
            className="mt-3 flex items-center gap-2 rounded-[10px] px-2.5 py-2"
            style={{ background: "var(--panel2)" }}
          >
            <Clock style={{ width: 13, height: 13, color: "var(--warn)" }} className="shrink-0" />
            <span className="text-[11.5px]" style={{ color: "var(--ink2)" }}>
              {due < 0
                ? "Payment overdue"
                : due === 0
                  ? "Payment due today"
                  : `Payment due in ${due} day${due === 1 ? "" : "s"}`}
            </span>
            <Mono className="ml-auto text-[11.5px] font-semibold" style={{ color: "var(--ink)" }}>
              {formatMoney(amountDue(account))}
            </Mono>
          </div>
        )}

        <div
          className="mt-3.5 flex items-center gap-2 pt-3"
          style={{ borderTop: "1px solid var(--line)" }}
        >
          <span className="truncate text-[11px]" style={{ color: "var(--ink3)" }}>
            {activity === null
              ? "No transactions yet"
              : `${activity.count} in ${monthLabelLong(getMonthKey(activity.latest))} · ${formatMoney(activity.spent, { cents: false })} spent`}
          </span>
          <span
            className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-semibold"
            style={{ color: "var(--em)" }}
          >
            Open <ArrowRight style={{ width: 12, height: 12 }} />
          </span>
        </div>
      </Card>
    </Link>
  );
}
