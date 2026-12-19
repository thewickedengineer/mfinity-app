"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Check, X, CheckCheck, Loader2 } from "lucide-react";
import type { DocumentResult, ReviewDecision, StatementDocument, Transaction, TransactionCategory } from "@/lib/types";
import { CATEGORY_CONFIG, REVIEW_THRESHOLD } from "@/lib/types";
import { Card, CardHeader, AutoGrid } from "@/components/ui/card";
import { Mono, Pill } from "@/components/ui/figures";
import { Button, ProgressBar } from "@/components/ui/bits";
import { CategoryChip } from "@/components/ui/icon-chip";
import { DocumentStatusPill } from "@/components/document-status";
import { useDocuments } from "@/components/documents-provider";
import { ACCOUNT_TYPE_LABELS } from "@/lib/account-types";
import { statementTotals } from "@/lib/aggregates";
import { formatMoney } from "@/lib/utils";
import { AmountInput } from "./amount-input";
import { Fact } from "./fact";
import { StatementSummary } from "./statement-summary";

const CATEGORIES = Object.keys(CATEGORY_CONFIG) as TransactionCategory[];

/** Rows at or above this confidence get the light "Accept" treatment. */
const ACCEPT_THRESHOLD = 0.75;

interface ReviewRow extends Transaction {
  selected: boolean;
  confirmed: boolean;
  /** Matches a transaction an earlier statement added. Left out unless the user includes it. */
  matched: boolean;
}

export function ReviewScreen({
  document: doc, result, alreadyAdded,
}: {
  document: StatementDocument;
  result: DocumentResult;
  alreadyAdded: string[];
}) {
  const router = useRouter();
  const { refresh } = useDocuments();
  const { facts, holdings } = result;
  const isInvestment = doc.accountType === "investment";
  const isCard = doc.accountType === "credit_card";

  const [rows, setRows] = useState<ReviewRow[]>(() => {
    const matched = new Set(alreadyAdded);
    return result.transactions.map((t) => ({
      ...t,
      matched: matched.has(t.id),
      selected: !matched.has(t.id),
      confirmed: (t.confidence ?? 1) >= REVIEW_THRESHOLD,
    }));
  });
  // Null until edited, so the summary follows the rows when nothing is printed.
  const [paymentDue, setPaymentDue] = useState<number | null>(null);
  const [dueDate, setDueDate] = useState(facts.paymentDueDate ?? "");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const patch = (id: string, next: Partial<ReviewRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...next } : r)));

  const toggleHolding = (id: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const selectedRows = rows.filter((r) => r.selected);
  const keptHoldings = holdings.filter((h) => !excluded.has(h.id));
  const keptCount = isInvestment ? keptHoldings.length : selectedRows.length;
  const unconfirmed = selectedRows.filter((r) => !r.confirmed && (r.confidence ?? 1) < REVIEW_THRESHOLD).length;
  const autoCategorised = rows.filter((r) => (r.confidence ?? 1) >= ACCEPT_THRESHOLD).length;
  const lowConfidence = rows.filter((r) => (r.confidence ?? 1) < REVIEW_THRESHOLD).length;

  // A matched row left out is still on this statement, so it still counts
  // towards its balance. A row excluded for any other reason does not.
  const matchedOut = rows.filter((r) => r.matched && !r.selected);
  const totals = statementTotals(
    [...selectedRows, ...matchedOut],
    paymentDue === null ? facts : { ...facts, paymentDue },
    doc.accountType
  );
  const closeDate = facts.statementCloseDate ?? facts.statementEndDate;
  const dueBeforeClose = isCard && dueDate !== "" && closeDate !== undefined && dueDate <= closeDate;

  const missingCardFacts = doc.accountType === "credit_card"
    ? ([
        ["credit limit", facts.creditLimit],
        ["statement close date", facts.statementCloseDate],
        ["payment due date", dueDate || undefined],
        ["minimum payment", facts.minimumPayment],
        ["interest rate", facts.interestRate],
      ] as const)
        .filter(([, value]) => value === undefined)
        .map(([label]) => label)
    : [];

  const dates = rows.map((r) => r.date.slice(0, 10)).sort();
  const period = dates.length ? `${dates[0]} → ${dates[dates.length - 1]}` : facts.statementDate ?? "—";

  async function save() {
    const decisions: ReviewDecision[] = isInvestment
      ? keptHoldings.map(({ id }) => ({ id, action: "save" }))
      : rows.map((r) => ({
          id: r.id,
          action: r.selected ? "save" : r.matched ? "already_added" : "exclude",
          matchSeen: r.matched,
          category: r.category,
          confirmed: r.confirmed,
          amount: r.amount,
          type: r.type,
        }));
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/documents/${doc.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: decisions,
          ...(isCard && { paymentDue: paymentDue ?? undefined, paymentDueDate: dueDate || null }),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? "Could not save");
        const matches = new Set<string>(data?.alreadyAdded ?? []);
        if (matches.size > 0) {
          setRows((prev) => prev.map((r) => (matches.has(r.id) ? { ...r, matched: true, selected: false } : r)));
        }
        setSaving(false);
        return;
      }
      // The page re-renders as "Reviewed" once the server sees the new status.
      await refresh();
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setSaving(false);
    }
  }

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center gap-2.5">
          <Mono className="min-w-0 truncate text-[12.5px] font-semibold" style={{ color: "var(--ink)" }}>
            {doc.filename}
          </Mono>
          <DocumentStatusPill status={doc.status} />
          <Mono className="text-[11px]" style={{ color: "var(--ink3)" }}>
            {isInvestment ? `${holdings.length} holdings` : `${rows.length} rows`}
          </Mono>
        </div>

        <AutoGrid min={170} gap={0} className="mt-4">
          <Fact
            label="Account"
            value={doc.accountName}
            sub={[
              ACCOUNT_TYPE_LABELS[doc.accountType],
              facts.institution,
              facts.cardName,
              facts.mask && `•••• ${facts.mask}`,
            ].filter(Boolean).join(" · ")}
          />
          <Fact label="Period" value={period} mono divider />
          {isInvestment ? (
            <Fact
              label="Total value"
              value={formatMoney(facts.totalValue ?? holdings.reduce((sum, h) => sum + h.marketValue, 0))}
              mono
              divider
            />
          ) : (
            <>
              <Fact label="Auto-categorised" value={`${autoCategorised} of ${rows.length}`} mono tone="em" divider />
            </>
          )}
        </AutoGrid>

        {!isInvestment && (
          <div className="mt-3.5 pt-3.5" style={{ borderTop: "1px solid var(--line)" }}>
            <StatementSummary
              totals={totals}
              accountType={doc.accountType}
              due={
                <AmountInput
                  value={totals.paymentDue}
                  onCommit={setPaymentDue}
                  label="Payment due"
                  className="w-full max-w-[130px]"
                />
              }
              dueDate={
                <input
                  type="date"
                  aria-label="Payment due date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mf-num w-full max-w-[150px] rounded-md px-1.5 py-1 text-[12px] font-semibold outline-none"
                  style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
                />
              }
            />
            {dueBeforeClose && (
              <p className="mt-2 text-[11.5px]" style={{ color: "var(--warn)" }}>
                The due date is on or before the statement close ({closeDate}). Check it.
              </p>
            )}
          </div>
        )}

        {/* The billing cycle read off the statement. These populate the
            utilisation bar and the due-date strip on the account, so the
            review step is the last chance to notice they came back empty. */}
        {doc.accountType === "credit_card" && (
          <div className="mt-3.5 pt-3.5" style={{ borderTop: "1px solid var(--line)" }}>
            <AutoGrid min={140} gap={0}>
              <Fact label="Credit limit" value={facts.creditLimit !== undefined ? formatMoney(facts.creditLimit) : "—"} mono />
              <Fact label="Statement close" value={facts.statementCloseDate ?? "—"} mono divider />
              <Fact
                label="Minimum payment"
                value={facts.minimumPayment !== undefined ? formatMoney(facts.minimumPayment) : "—"}
                mono
                divider
              />
              <Fact
                label="Interest rate"
                value={facts.interestRate !== undefined ? `${facts.interestRate.toFixed(2)}%` : "—"}
                mono
                divider
              />
            </AutoGrid>
            {missingCardFacts.length > 0 && (
              <p className="mt-2.5 text-[11.5px]" style={{ color: "var(--ink3)" }}>
                Not found on this statement: {missingCardFacts.join(", ")}. Saving still works — the next
                statement that prints them fills them in.
              </p>
            )}
          </div>
        )}

        {matchedOut.length > 0 && (
          <p className="mt-3.5 text-[11.5px]" style={{ color: "var(--ink2)" }}>
            {matchedOut.length} row{matchedOut.length === 1 ? "" : "s"} marked “Already added” match
            {matchedOut.length === 1 ? "es" : ""} a transaction saved from an earlier statement and will be left out.
            Include any that are really new.
          </p>
        )}
        <div
          className="mt-4 flex flex-wrap items-center gap-2.5 pt-3.5"
          style={{ borderTop: "1px solid var(--line)" }}
        >
          {unconfirmed > 0 ? (
            <>
              <CircleAlert style={{ width: 14, height: 14, color: "var(--warn)" }} />
              <span className="text-[12px]" style={{ color: "var(--warn)" }}>
                {unconfirmed} row{unconfirmed === 1 ? "" : "s"} scored below{" "}
                {Math.round(REVIEW_THRESHOLD * 100)}% confidence — confirm them before saving.
              </span>
            </>
          ) : (
            <>
              <CheckCheck style={{ width: 14, height: 14, color: "var(--em)" }} />
              <span className="text-[12px]" style={{ color: "var(--ink2)" }}>
                Everything selected is confirmed.
              </span>
            </>
          )}
          <div className="ml-auto">
            <Button variant="primary" onClick={save} disabled={saving || unconfirmed > 0}>
              {saving ? (
                <><Loader2 className="animate-spin" style={{ width: 13, height: 13 }} /> Saving…</>
              ) : keptCount > 0 ? `Save ${keptCount} and mark reviewed` : "Mark reviewed, save nothing"}
            </Button>
          </div>
        </div>
        {error && <p className="mt-3 text-[12px]" style={{ color: "var(--bad)" }}>{error}</p>}
      </Card>

      {isInvestment ? (
        <Card padded={false}>
          <div className="px-4 py-3.5"><CardHeader title="Holdings" count={holdings.length} countTone="ink" /></div>
          <div className="overflow-x-auto">
            <div style={{ minWidth: 620 }}>
              <div
                className="flex items-center gap-3 px-4 py-2.5"
                style={{ borderBottom: "1px solid var(--line)", borderTop: "1px solid var(--line)" }}
              >
                <Col className="w-[80px]">Symbol</Col>
                <Col className="flex-1">Name</Col>
                <Col className="w-[90px] text-right">Quantity</Col>
                <Col className="w-[110px] text-right">Price</Col>
                <Col className="w-[120px] text-right">Value</Col>
                <Col className="w-[28px]" />
              </div>
              {holdings.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center gap-3 px-4 py-2.5"
                  style={{ borderBottom: "1px solid var(--line)", opacity: excluded.has(h.id) ? 0.4 : 1 }}
                >
                  <Mono className="w-[80px] shrink-0 truncate text-[11.5px]" style={{ color: "var(--ink)" }}>{h.symbol}</Mono>
                  <span className="min-w-0 flex-1 truncate text-[11.5px]" style={{ color: "var(--ink2)" }}>{h.name}</span>
                  <Mono className="w-[90px] shrink-0 text-right text-[11.5px]" style={{ color: "var(--ink)" }}>{h.quantity}</Mono>
                  <Mono className="w-[110px] shrink-0 text-right text-[11.5px]" style={{ color: "var(--ink)" }}>{formatMoney(h.currentPrice)}</Mono>
                  <Mono className="w-[120px] shrink-0 text-right text-[12px] font-semibold" style={{ color: "var(--ink)" }}>{formatMoney(h.marketValue)}</Mono>
                  <ExcludeButton excluded={excluded.has(h.id)} onClick={() => toggleHolding(h.id)} />
                </div>
              ))}
            </div>
          </div>
        </Card>
      ) : (
        <Card padded={false}>
          <div className="flex items-center gap-2.5 px-4 py-3.5">
            <CardHeader title="Review queue" count={rows.length} countTone="ink" />
            <div className="ml-auto">
              <Button
                size="sm"
                onClick={() => setRows((prev) => prev.map((r) => ({ ...r, confirmed: true })))}
                disabled={lowConfidence === 0}
              >
                Accept all suggestions
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div style={{ minWidth: 900 }}>
              <div
                className="flex items-center gap-3 px-4 py-2.5"
                style={{ borderBottom: "1px solid var(--line)", borderTop: "1px solid var(--line)" }}
              >
                <Col className="w-[62px]">Date</Col>
                <Col className="flex-1">Description</Col>
                <Col className="w-[138px] text-right">Amount</Col>
                <Col className="w-[176px]">Suggested category</Col>
                <Col className="w-[96px]">Confidence</Col>
                <Col className="w-[132px] text-right">Confirm</Col>
              </div>

              {rows.map((r) => {
                const confidence = r.confidence ?? 1;
                const tone =
                  confidence >= ACCEPT_THRESHOLD ? "var(--em)" : confidence >= 0.55 ? "var(--warn)" : "var(--bad)";
                return (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 px-4 py-2.5"
                    style={{
                      borderBottom: "1px solid var(--line)",
                      background: confidence < 0.55 ? "rgba(239,68,68,.04)" : undefined,
                      opacity: r.selected ? 1 : 0.4,
                    }}
                  >
                    <Mono className="w-[62px] shrink-0 text-[11.5px]" style={{ color: "var(--ink3)" }}>
                      {r.date.slice(5)}
                    </Mono>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <Mono className="min-w-0 truncate text-[11.5px]" style={{ color: "var(--ink)" }}>
                        {r.description}
                      </Mono>
                      {r.matched && <span className="shrink-0"><Pill tone="warn" filled>Already added</Pill></span>}
                    </span>
                    <span className="flex w-[138px] shrink-0 items-center justify-end gap-1">
                      <button
                        onClick={() => patch(r.id, {
                          type: r.type === "credit" ? "debit" : "credit", matched: false, selected: true, confirmed: true,
                        })}
                        aria-label={`${r.type === "credit" ? "Money in" : "Money out"}. Switch direction for ${r.description}`}
                        title={r.type === "credit" ? "Money in — click to make it money out" : "Money out — click to make it money in"}
                        className="mf-num flex h-[27px] w-[24px] shrink-0 items-center justify-center rounded-md text-[13px] font-semibold"
                        style={{ border: "1px solid var(--line)", color: r.type === "credit" ? "var(--em)" : "var(--ink2)" }}
                      >
                        {r.type === "credit" ? "+" : "−"}
                      </button>
                      <AmountInput
                        value={r.amount}
                        // A corrected amount is a different transaction from the one it matched.
                        onCommit={(amount) => patch(r.id, { amount, matched: false, selected: true, confirmed: true })}
                        label={`Amount for ${r.description}`}
                        className="w-[104px] text-right"
                        style={r.type === "credit" ? { color: "var(--em)" } : undefined}
                      />
                    </span>

                    <div className="flex w-[176px] shrink-0 items-center gap-1.5">
                      <CategoryChip category={r.category} size={22} />
                      <select
                        value={r.category}
                        onChange={(e) => patch(r.id, { category: e.target.value as TransactionCategory })}
                        className="min-w-0 flex-1 rounded-md px-1.5 py-1 text-[11px] outline-none"
                        style={{ background: "var(--panel2)", border: "1px solid var(--line)", color: "var(--ink)" }}
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>{CATEGORY_CONFIG[c].label}</option>
                        ))}
                      </select>
                    </div>

                    <div className="w-[96px] shrink-0">
                      {r.confidence === undefined ? (
                        <span className="text-[10.5px]" style={{ color: "var(--ink3)" }}>—</span>
                      ) : (
                        <>
                          <ProgressBar value={confidence * 100} height={4} color={tone} />
                          <Mono className="mt-1 block text-[10px]" style={{ color: tone }}>
                            {Math.round(confidence * 100)}%
                          </Mono>
                        </>
                      )}
                    </div>

                    <div className="flex w-[132px] shrink-0 justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant={r.confirmed ? "ghost" : confidence >= ACCEPT_THRESHOLD ? "quiet" : "primary"}
                        onClick={() => patch(r.id, { confirmed: !r.confirmed, selected: true })}
                      >
                        {r.confirmed ? <Check style={{ width: 12, height: 12 }} /> : null}
                        {r.confirmed ? "Confirmed" : confidence >= ACCEPT_THRESHOLD ? "Accept" : "Confirm"}
                      </Button>
                      <ExcludeButton excluded={!r.selected} onClick={() => patch(r.id, { selected: !r.selected })} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}
    </>
  );
}

function ExcludeButton({ excluded, onClick }: { excluded: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={excluded ? "Include row" : "Exclude row"}
      className="shrink-0 rounded-md p-1.5"
      style={{ color: "var(--ink3)", border: "1px solid var(--line)" }}
    >
      <X style={{ width: 12, height: 12 }} />
    </button>
  );
}

function Col({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <div
      className={`text-[9.5px] font-bold uppercase tracking-[.13em] ${className ?? ""}`}
      style={{ color: "var(--ink3)" }}
    >
      {children}
    </div>
  );
}
