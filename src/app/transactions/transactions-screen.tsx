"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Repeat2, Sparkles, Search } from "lucide-react";
import type { Account, Transaction, TransactionCategory } from "@/lib/types";
import { CATEGORY_CONFIG } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Mono } from "@/components/ui/figures";
import { EmptyState } from "@/components/ui/bits";
import { CategoryChip, CategoryTag } from "@/components/ui/icon-chip";
import { DropdownChip } from "@/components/ui/dropdown-chip";
import { useMonthParam } from "@/lib/use-month-param";
import { getMonthKey, formatMoney, dayLabel, monthLabelLong } from "@/lib/utils";
import { isIncome } from "@/lib/aggregates";
import { TransactionEditor } from "./transaction-editor";

const AMOUNT_BANDS: { value: string; label: string; test: (n: number) => boolean }[] = [
  { value: "",     label: "Any amount",   test: () => true },
  { value: "lt50", label: "Under $50",    test: (n) => n < 50 },
  { value: "50",   label: "$50 – $200",   test: (n) => n >= 50 && n < 200 },
  { value: "200",  label: "$200 – $1,000", test: (n) => n >= 200 && n < 1000 },
  { value: "1000", label: "Over $1,000",  test: (n) => n >= 1000 },
];

export function TransactionsScreen({
  transactions,
  accounts,
}: {
  transactions: Transaction[];
  accounts: Account[];
}) {
  const { month } = useMonthParam();
  const params = useSearchParams();

  // Local copy so an edit or delete reflects immediately; the server list is
  // re-fetched on navigation.
  const [all, setAll] = useState(transactions);
  const [editing, setEditing] = useState<Transaction | null>(null);

  const [query, setQuery] = useState("");
  const [account, setAccount] = useState(params.get("account") ?? "");
  const [category, setCategory] = useState("");
  const [band, setBand] = useState("");
  const [reviewOnly, setReviewOnly] = useState(params.get("review") === "1");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bandTest = AMOUNT_BANDS.find((b) => b.value === band)?.test ?? (() => true);

    return all
      .filter((t) => getMonthKey(t.date) === month)
      .filter((t) => (account ? t.accountName === account : true))
      .filter((t) => (category ? t.category === category : true))
      .filter((t) => bandTest(t.amount))
      .filter((t) => (reviewOnly ? t.needsReview : true))
      .filter((t) =>
        q
          ? t.description.toLowerCase().includes(q) ||
            CATEGORY_CONFIG[t.category].label.toLowerCase().includes(q) ||
            t.amount.toFixed(2).includes(q)
          : true
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [all, month, account, category, band, reviewOnly, query]);

  const days = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of rows) {
      const key = t.date.slice(0, 10);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(t);
    }
    return [...map.entries()];
  }, [rows]);

  const accountOptions = [
    { value: "", label: "All accounts" },
    ...[...new Set(accounts.map((a) => a.name))].map((n) => ({ value: n, label: n })),
  ];
  const categoryOptions = [
    { value: "", label: "All categories" },
    ...(Object.keys(CATEGORY_CONFIG) as TransactionCategory[]).map((c) => ({
      value: c,
      label: CATEGORY_CONFIG[c].label,
    })),
  ];

  return (
    <div className="flex flex-col gap-3.5">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex min-w-[260px] flex-1 items-center gap-2 rounded-lg px-2.5 py-[7px]"
          style={{ background: "var(--panel)", border: "1px solid var(--line)" }}
        >
          <Search style={{ width: 14, height: 14, color: "var(--ink3)" }} className="shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search merchant, category or amount"
            className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
            style={{ color: "var(--ink)" }}
          />
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-bold tracking-[.1em]"
            style={{ background: "var(--panel2)", color: "var(--ink3)" }}
            title="Natural-language search arrives with Chanakya"
          >
            <Sparkles style={{ width: 9, height: 9 }} /> SOON
          </span>
        </div>

        <DropdownChip label="All accounts" value={account} options={accountOptions} onChange={setAccount} />
        <DropdownChip label="All categories" value={category} options={categoryOptions} onChange={setCategory} />
        <DropdownChip
          label="Any amount"
          value={band}
          options={AMOUNT_BANDS.map(({ value, label }) => ({ value, label }))}
          onChange={setBand}
        />
        <button
          onClick={() => setReviewOnly((r) => !r)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-[7px] text-[12px] font-medium transition-colors duration-150"
          style={{
            background: reviewOnly ? "var(--emdim)" : "var(--panel)",
            border: `1px solid ${reviewOnly ? "var(--em)" : "var(--line)"}`,
            color: reviewOnly ? "var(--em)" : "var(--ink2)",
          }}
        >
          Needs review
        </button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={`No transactions in ${monthLabelLong(month)}`}
          body="Try a different month from the header, or clear the filters above."
        />
      ) : (
        <Card padded={false}>
          {/* Column header — desktop only */}
          <div
            className="hidden items-center gap-3 px-4 py-2.5 md:flex"
            style={{ borderBottom: "1px solid var(--line)" }}
          >
            <HeaderCell className="w-[62px]">Date</HeaderCell>
            <HeaderCell className="flex-1">Description</HeaderCell>
            <HeaderCell className="w-[150px]">Category</HeaderCell>
            <HeaderCell className="w-[132px]">Account</HeaderCell>
            <HeaderCell className="w-[62px]">Flags</HeaderCell>
            <HeaderCell className="w-[108px] text-right">Amount</HeaderCell>
          </div>

          {days.map(([date, items]) => {
            const net = items.reduce((s, t) => s + (isIncome(t) ? t.amount : t.type === "debit" ? -t.amount : 0), 0);
            return (
              <div key={date}>
                <div
                  className="flex items-center gap-3 px-4 py-2"
                  style={{ background: "var(--panel2)", borderBottom: "1px solid var(--line)" }}
                >
                  <span className="text-[11px] font-semibold" style={{ color: "var(--ink2)" }}>
                    {dayLabel(date)}
                  </span>
                  <Mono
                    className="ml-auto text-[11px] font-semibold"
                    style={{ color: net >= 0 ? "var(--em)" : "var(--ink2)" }}
                  >
                    {formatMoney(net, { signed: true })}
                  </Mono>
                </div>

                {items.map((t) => (
                  <Row key={t.id} tx={t} onEdit={() => setEditing(t)} />
                ))}
              </div>
            );
          })}
        </Card>
      )}

      {editing && (
        <TransactionEditor
          tx={editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setAll((prev) => prev.map((t) => (t.id === next.id ? next : t)));
            setEditing(null);
          }}
          onDeleted={(id) => {
            setAll((prev) => prev.filter((t) => t.id !== id));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function HeaderCell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`text-[9.5px] font-bold uppercase tracking-[.13em] ${className ?? ""}`}
      style={{ color: "var(--ink3)" }}
    >
      {children}
    </div>
  );
}

function Row({ tx, onEdit }: { tx: Transaction; onEdit: () => void }) {
  const credit = isIncome(tx);
  const amount = credit ? tx.amount : tx.type === "credit" ? tx.amount : -tx.amount;

  return (
    <>
      {/* Desktop */}
      <button
        onClick={onEdit}
        className="hidden w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-[var(--panel2)] md:flex"
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <Mono className="w-[62px] shrink-0 text-[11.5px]" style={{ color: "var(--ink3)" }}>
          {tx.date.slice(5)}
        </Mono>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <CategoryChip category={tx.category} size={26} />
          <span className="truncate text-[12.5px]" style={{ color: "var(--ink)" }}>{tx.description}</span>
        </div>
        <div className="w-[150px] shrink-0">
          <CategoryTag category={tx.category} />
        </div>
        <div className="w-[132px] shrink-0 truncate text-[11.5px]" style={{ color: "var(--ink2)" }}>
          {tx.accountName}
        </div>
        <div className="flex w-[62px] shrink-0 items-center gap-1">
          <Flags tx={tx} />
        </div>
        <Mono
          className="w-[108px] shrink-0 text-right text-[12.5px] font-semibold"
          style={{ color: credit ? "var(--em)" : "var(--ink)" }}
        >
          {formatMoney(amount)}
        </Mono>
      </button>

      {/* Mobile card */}
      <button
        onClick={onEdit}
        className="flex w-full items-center gap-2.5 px-4 py-3 text-left md:hidden"
        style={{ borderBottom: "1px solid var(--line)" }}
      >
        <CategoryChip category={tx.category} size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px]" style={{ color: "var(--ink)" }}>{tx.description}</div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <Mono className="text-[10.5px]" style={{ color: "var(--ink3)" }}>{tx.date.slice(5)}</Mono>
            <span className="text-[10.5px]" style={{ color: "var(--ink3)" }}>· {tx.accountName}</span>
            <Flags tx={tx} />
          </div>
        </div>
        <Mono
          className="shrink-0 text-[12.5px] font-semibold"
          style={{ color: credit ? "var(--em)" : "var(--ink)" }}
        >
          {formatMoney(amount)}
        </Mono>
      </button>
    </>
  );
}

function Flags({ tx }: { tx: Transaction }) {
  return (
    <>
      {tx.isRecurring && (
        <span
          title="Recurring"
          className="flex items-center justify-center"
          style={{ width: 20, height: 20, borderRadius: 5, background: "#6366f122" }}
        >
          <Repeat2 style={{ width: 11, height: 11, color: "#6366f1" }} />
        </span>
      )}
      {tx.needsReview && (
        <span
          title="Category needs review"
          className="flex items-center justify-center"
          style={{ width: 20, height: 20, borderRadius: 5, background: "rgba(245,158,11,.16)" }}
        >
          <Sparkles style={{ width: 11, height: 11, color: "var(--warn)" }} />
        </span>
      )}
    </>
  );
}
