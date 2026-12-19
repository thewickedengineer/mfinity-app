"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft, Repeat2, Pencil, Landmark, CreditCard, PiggyBank, BriefcaseBusiness,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Account, AccountType, Transaction } from "@/lib/types";
import { CATEGORY_CONFIG } from "@/lib/types";
import { Card, CardHeader, Eyebrow, AutoGrid } from "@/components/ui/card";
import { Figure, Mono } from "@/components/ui/figures";
import { ProgressBar } from "@/components/ui/bits";
import { CategoryChip, CategoryTag, IconChip } from "@/components/ui/icon-chip";
import { usePageTitle } from "@/components/page-header";
import { accountCycle, amountDue, categoryRollup, dailySpend, hotDayThreshold, utilisation } from "@/lib/aggregates";
import { formatMoney, formatPct, daysUntil, monthLabelLong, monthLabelShort, getMonthKey } from "@/lib/utils";
import { AccountMetaEditor } from "./account-meta-editor";

const TYPE_ICON: Record<AccountType, LucideIcon> = {
  chequing: Landmark, savings: PiggyBank, credit_card: CreditCard, investment: BriefcaseBusiness,
};

const TYPE_LABEL: Record<AccountType, string> = {
  chequing: "chequing", savings: "savings", credit_card: "credit card", investment: "investment",
};

export function AccountDetailScreen({
  account: initialAccount,
  transactions,
}: {
  account: Account;
  transactions: Transaction[];
}) {
  const [account, setAccount] = useState(initialAccount);
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const { setTitle } = usePageTitle();

  useEffect(() => {
    setTitle(`Accounts / ${account.name}`);
    return () => setTitle(null);
  }, [account.name, setTitle]);

  const isCard = account.type === "credit_card";
  const util = utilisation(account);
  const Icon = TYPE_ICON[account.type];

  const cycle = useMemo(() => accountCycle(account, transactions), [account, transactions]);
  const cycleRows = cycle.transactions;
  const cycleSpend = cycleRows.filter((t) => t.type === "debit").reduce((s, t) => s + t.amount, 0);

  const strip = useMemo(
    () => (cycleRows.length === 0 ? [] : dailySpend(cycleRows, cycle.from, cycle.to)),
    [cycleRows, cycle.from, cycle.to]
  );
  const stripMax = Math.max(1, ...strip.map((d) => d.amount));
  const hotDay = hotDayThreshold(strip.map((d) => d.amount));

  const categories = useMemo(() => categoryRollup(cycleRows).slice(0, 6), [cycleRows]);
  const catMax = Math.max(1, ...categories.map((c) => c.amount));

  const recurring = useMemo(() => {
    const map = new Map<string, { description: string; amount: number; category: Transaction["category"] }>();
    for (const t of transactions) {
      if (!t.isRecurring || t.type !== "debit") continue;
      map.set(`${t.description}|${t.amount}`, { description: t.description, amount: t.amount, category: t.category });
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount).slice(0, 6);
  }, [transactions]);
  const recurringTotal = recurring.reduce((s, r) => s + r.amount, 0);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const rows = [...cycleRows].sort((a, b) => b.date.localeCompare(a.date));
    return q ? rows.filter((t) => t.description.toLowerCase().includes(q)) : rows;
  }, [cycleRows, filter]);

  const due = account.paymentDueDate ? daysUntil(account.paymentDueDate) : null;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Three-panel header */}
      <Card padded={false}>
        <AutoGrid min={260} gap={0}>
          {/* Identity + balance */}
          <div className="p-5" style={{ borderRight: "1px solid var(--line)" }}>
            <div className="flex items-center gap-2.5">
              <Link
                href="/accounts"
                aria-label="Back to accounts"
                className="rounded-md p-1"
                style={{ color: "var(--ink2)", border: "1px solid var(--line)" }}
              >
                <ChevronLeft style={{ width: 14, height: 14 }} />
              </Link>
              <IconChip icon={Icon} size={30} radius={8} color={isCard ? "#f59e0b" : "#10b981"} />
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-semibold" style={{ color: "var(--ink)" }}>
                  {account.name}
                </div>
                <Mono className="text-[11px]" style={{ color: "var(--ink3)" }}>
                  {[isCard ? account.cardName : undefined, account.mask && `•••• ${account.mask}`, TYPE_LABEL[account.type]]
                    .filter(Boolean).join(" · ")}
                </Mono>
              </div>
              <button
                onClick={() => setEditing(true)}
                aria-label="Edit account details"
                className="ml-auto shrink-0 rounded-md p-1.5"
                style={{ color: "var(--ink3)", border: "1px solid var(--line)" }}
              >
                <Pencil style={{ width: 12, height: 12 }} />
              </button>
            </div>

            <div className="mt-4">
              <Figure
                amount={isCard ? Math.abs(account.balance) : account.balance}
                size="screen"
                tone={isCard ? "bad" : "ink"}
                sign={!isCard}
              />
            </div>

            {isCard && account.creditLimit ? (
              <div className="mt-3.5">
                <div className="mb-1.5 flex items-center gap-2">
                  <Mono className="text-[11.5px]" style={{ color: "var(--ink2)" }}>
                    {formatMoney(Math.abs(account.balance), { cents: false })} of{" "}
                    {formatMoney(account.creditLimit, { cents: false })} limit
                  </Mono>
                  <Mono
                    className="ml-auto text-[11.5px] font-semibold"
                    style={{ color: (util ?? 0) > 30 ? "var(--warn)" : "var(--ink2)" }}
                  >
                    {formatPct(util ?? 0, 0)}
                  </Mono>
                </div>
                <ProgressBar
                  value={util ?? 0}
                  height={6}
                  color={(util ?? 0) > 30 ? "var(--warn)" : "var(--em)"}
                  marker={30}
                />
                <p className="mt-1.5 text-[10.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
                  Marker at 30% — the line that affects your credit score.
                </p>
              </div>
            ) : (
              account.balanceDate && (
                <p className="mt-2 text-[11px]" style={{ color: "var(--ink3)" }}>
                  As of {monthLabelLong(account.balanceDate.slice(0, 7))}
                </p>
              )
            )}
          </div>

          {/* Payment due */}
          {isCard ? (
            <div className="p-5" style={{ borderRight: "1px solid var(--line)" }}>
              <Eyebrow tone="warn">Payment due</Eyebrow>
              <div className="mt-2">
                <Figure amount={amountDue(account)} size="large" sign={false} />
              </div>
              <div className="mt-3.5 flex flex-col gap-2">
                <MetaRow label="Statement closes" value={account.statementCloseDate ?? "—"} mono />
                <MetaRow
                  label="Due date"
                  value={
                    account.paymentDueDate
                      ? `${account.paymentDueDate}${due !== null && due >= 0 ? ` · in ${due}d` : ""}`
                      : "—"
                  }
                  mono
                  tone="warn"
                />
                <MetaRow
                  label="Minimum"
                  value={account.minimumPayment !== undefined ? formatMoney(account.minimumPayment) : "—"}
                  mono
                />
                <MetaRow
                  label="Interest if carried"
                  value={
                    account.interestRate !== undefined
                      ? formatMoney((Math.abs(account.balance) * account.interestRate) / 100 / 12)
                      : "—"
                  }
                  mono
                  tone="bad"
                />
              </div>
              <p className="mt-3 text-[10.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
                mFinity does not move money. Pay from your bank, then import the next statement.
              </p>
            </div>
          ) : (
            <div className="p-5" style={{ borderRight: "1px solid var(--line)" }}>
              <Eyebrow>This account</Eyebrow>
              <div className="mt-3.5 flex flex-col gap-2">
                <MetaRow label="Institution" value={account.institution ?? "—"} />
                <MetaRow label="Type" value={TYPE_LABEL[account.type]} />
                <MetaRow label="Balance as of" value={account.balanceDate ?? "—"} mono />
                <MetaRow label="Transactions" value={String(transactions.length)} mono />
              </div>
            </div>
          )}

          {/* This cycle */}
          <div className="p-5">
            <Eyebrow>
              {cycle.fromStatement
                ? "This cycle"
                : cycleRows.length > 0
                  ? monthLabelShort(getMonthKey(cycle.to))
                  : "Recent activity"}
            </Eyebrow>
            <div className="mt-2">
              <Figure amount={cycleSpend} size="large" sign={false} />
            </div>
            <p className="mt-1 text-[11px]" style={{ color: "var(--ink3)" }}>
              across {cycleRows.length} transaction{cycleRows.length === 1 ? "" : "s"}
              {strip.length > 0 ? ` · ${strip.length} days` : ""}
            </p>
            {!cycle.fromStatement && cycleRows.length > 0 && (
              <p className="mt-1 text-[10.5px] leading-[1.5]" style={{ color: "var(--ink3)" }}>
                Latest statement month. A statement that prints its closing date shows the real billing cycle.
              </p>
            )}

            {strip.length > 0 && (
              <>
                <div className="mt-3.5 flex items-end gap-[3px]" style={{ height: 56 }}>
                  {strip.map((d) => {
                    const hot = d.amount > hotDay;
                    return (
                      <div
                        key={d.date}
                        title={`${d.date} · ${formatMoney(d.amount)}`}
                        className="flex-1"
                        style={{
                          height: d.amount === 0 ? 2 : `${Math.max(4, (d.amount / stripMax) * 100)}%`,
                          minWidth: 2,
                          maxWidth: 14,
                          borderRadius: 1,
                          background: d.amount === 0 ? "var(--line)" : hot ? "var(--warn)" : "var(--ink3)",
                          opacity: d.amount === 0 || hot ? 1 : 0.55,
                        }}
                      />
                    );
                  })}
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <Mono className="text-[9.5px] uppercase tracking-[.13em]" style={{ color: "var(--ink3)" }}>
                    {strip[0].date.slice(5)}
                  </Mono>
                  <Mono className="text-[9.5px] uppercase tracking-[.13em]" style={{ color: "var(--ink3)" }}>
                    {strip[strip.length - 1].date.slice(5)}
                  </Mono>
                </div>
              </>
            )}
          </div>
        </AutoGrid>
      </Card>

      {/* Body */}
      <AutoGrid min={300}>
        <div className="flex flex-col gap-3.5">
          <Card>
            <CardHeader title="Where it went" />
            <div className="mt-3 flex flex-col gap-2.5">
              {categories.length === 0 && <Empty text="No spending in this cycle." />}
              {categories.map((c) => (
                <div key={c.category} className="flex items-center gap-2.5">
                  <CategoryChip category={c.category} size={26} />
                  <span className="w-[104px] shrink-0 truncate text-[12px]" style={{ color: "var(--ink2)" }}>
                    {CATEGORY_CONFIG[c.category].label}
                  </span>
                  <ProgressBar
                    value={(c.amount / catMax) * 100}
                    height={5}
                    color={CATEGORY_CONFIG[c.category].color}
                  />
                  <Mono className="w-[74px] shrink-0 text-right text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                    {formatMoney(c.amount, { cents: false })}
                  </Mono>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Recurring on this account"
              icon={<Repeat2 style={{ width: 14, height: 14, color: "#6366f1" }} />}
              right={
                <Mono className="text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                  {formatMoney(recurringTotal)}
                </Mono>
              }
            />
            <div className="mt-3 flex flex-col gap-2.5">
              {recurring.length === 0 && <Empty text="Nothing detected as recurring yet." />}
              {recurring.map((r) => (
                <div key={r.description} className="flex items-center gap-2.5">
                  <CategoryChip category={r.category} size={26} />
                  <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: "var(--ink2)" }}>
                    {r.description}
                  </span>
                  <Mono className="shrink-0 text-[12px] font-semibold" style={{ color: "var(--ink)" }}>
                    {formatMoney(r.amount)}
                  </Mono>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Transactions"
            right={
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter"
                className="min-w-[140px] rounded-lg px-2.5 py-1.5 text-[11.5px] outline-none"
                style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
              />
            }
          />
          <div className="mt-3 flex flex-col">
            {visible.length === 0 && <Empty text="No transactions match." />}
            {visible.slice(0, 10).map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-2.5 py-2.5"
                style={{ borderBottom: "1px solid var(--line)" }}
              >
                <Mono className="w-[44px] shrink-0 text-[11px]" style={{ color: "var(--ink3)" }}>
                  {t.date.slice(5)}
                </Mono>
                <CategoryChip category={t.category} size={26} />
                <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: "var(--ink)" }}>
                  {t.description}
                </span>
                <div className="hidden shrink-0 sm:block">
                  <CategoryTag category={t.category} />
                </div>
                <Mono
                  className="w-[84px] shrink-0 text-right text-[12px] font-semibold"
                  style={{ color: t.type === "credit" ? "var(--em)" : "var(--ink)" }}
                >
                  {formatMoney(t.type === "credit" ? t.amount : -t.amount)}
                </Mono>
              </div>
            ))}
          </div>
          {visible.length > 10 && (
            <Link
              href={`/transactions?account=${encodeURIComponent(account.name)}`}
              className="mt-3 inline-block text-[11.5px] font-semibold"
              style={{ color: "var(--em)" }}
            >
              See all {visible.length} transactions →
            </Link>
          )}
        </Card>
      </AutoGrid>

      {editing && (
        <AccountMetaEditor
          account={account}
          onClose={() => setEditing(false)}
          // A rename or a type change rewrites the transactions too; reload them.
          onSaved={(next) => { setAccount(next); setEditing(false); router.refresh(); }}
        />
      )}
    </div>
  );
}

function MetaRow({
  label,
  value,
  mono,
  tone,
}: {
  label: string;
  value: string;
  mono?: boolean;
  tone?: "warn" | "bad";
}) {
  const color = tone === "warn" ? "var(--warn)" : tone === "bad" ? "var(--bad)" : "var(--ink)";
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11.5px]" style={{ color: "var(--ink3)" }}>{label}</span>
      <span className={mono ? "mf-num text-[11.5px] font-semibold" : "text-[11.5px] font-semibold"} style={{ color }}>
        {value}
      </span>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-2 text-[11.5px]" style={{ color: "var(--ink3)" }}>{text}</p>;
}
