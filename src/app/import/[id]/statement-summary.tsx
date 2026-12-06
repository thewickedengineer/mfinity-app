"use client";

import { CircleAlert } from "lucide-react";
import type { AccountType } from "@/lib/types";
import type { StatementTotals } from "@/lib/aggregates";
import { AutoGrid } from "@/components/ui/card";
import { formatMoney } from "@/lib/utils";
import { Fact } from "./fact";

const money = (v: number | undefined) => (v === undefined ? "—" : formatMoney(v));

/** Initial balance → what moved → what is due. `due` and `dueDate` are slots
 *  because reviewing edits them and a reviewed statement only shows them. */
export function StatementSummary({
  totals, accountType, due, dueDate,
}: {
  totals: StatementTotals;
  accountType: AccountType;
  due?: React.ReactNode;
  dueDate?: React.ReactNode;
}) {
  const isCard = accountType === "credit_card";
  return (
    <>
      <AutoGrid min={135} gap={0}>
        <Fact label="Initial balance" value={money(totals.opening)} mono />
        {isCard ? (
          <>
            <Fact label="Purchases & fees" value={formatMoney(totals.moneyOut, { signed: true })} mono divider />
            <Fact label="Payments & credits" value={formatMoney(-totals.moneyIn)} mono divider />
            <Fact label="Payment due" value={money(totals.paymentDue)} mono divider>{due}</Fact>
            <Fact label="Due date" value="—" mono divider>{dueDate}</Fact>
          </>
        ) : (
          <>
            <Fact label="Deposits" value={formatMoney(totals.moneyIn, { signed: true })} mono divider />
            <Fact label="Deductions" value={formatMoney(-totals.moneyOut)} mono divider />
            <Fact label="Closing balance" value={money(totals.closing)} mono divider />
          </>
        )}
      </AutoGrid>
      {totals.gap !== undefined && (
        <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-[1.5]" style={{ color: "var(--warn)" }}>
          <CircleAlert className="mt-0.5 shrink-0" style={{ width: 13, height: 13 }} />
          These rows add up to {formatMoney(totals.computed!)}, but the statement says{" "}
          {formatMoney(totals.computed! + totals.gap)}: {formatMoney(Math.abs(totals.gap))} apart. Look for a wrong
          amount, a missing row, or a payment counted as a purchase.
        </p>
      )}
    </>
  );
}
