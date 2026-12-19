import {
  addHoldings, commitReview, getAccountById, propagateRecurring, recordBalanceSnapshot,
  resolveAccountId, updateAccountMeta, upsertAccount,
} from "./store";
import { statementTotals } from "./aggregates";
import type {
  Account, AccountType, DocumentResult, StatementDocument, StatementFacts, Transaction, Upload,
} from "./types";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type StatementMeta = Pick<
  Account,
  "institution" | "cardName" | "mask" | "creditLimit" | "statementCloseDate"
  | "paymentDue" | "paymentDueDate" | "minimumPayment" | "interestRate"
>;

/** Card/bank details read off the statement. `upsertAccount` COALESCEs these,
 *  so omitting a field leaves whatever is already on the account untouched —
 *  never pass a zero or an empty string in place of "not on the statement". */
function statementMeta(facts: StatementFacts, accountType: AccountType): StatementMeta {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const positive = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
  const date = (v: unknown) => (typeof v === "string" && ISO_DATE.test(v) ? v : undefined);

  // Statements print the full card number; only the last four are ever shown.
  const digits = text(facts.mask)?.replace(/\D/g, "") ?? "";

  const meta: StatementMeta = {
    institution: text(facts.institution),
    mask: digits.length >= 4 ? digits.slice(-4) : undefined,
  };

  // The cycle fields drive the utilisation bar, the 30% marker and the due-date
  // strip — all card-only UI. Writing them onto a chequing account would show
  // a utilisation bar on something that has no limit.
  if (accountType !== "credit_card") return meta;

  return {
    ...meta,
    cardName: text(facts.cardName),
    creditLimit: positive(facts.creditLimit),
    statementCloseDate: date(facts.statementCloseDate),
    paymentDueDate: date(facts.paymentDueDate),
    minimumPayment: positive(facts.minimumPayment),
    interestRate: positive(facts.interestRate),
  };
}

export interface SaveCounts {
  inserted: number;
  skipped: number;
}

export interface ReviewedStatement {
  facts: StatementFacts;
  /** Every one of these is saved. */
  transactions: Transaction[];
  /** On the statement, but an earlier one added them. They still count towards its balance. */
  alreadyAdded: Transaction[];
  holdings: DocumentResult["holdings"];
}

/** Saves a reviewed statement: account balance and details, then its rows. */
export async function saveReviewedStatement(
  doc: StatementDocument,
  reviewed: ReviewedStatement,
  userId: string
): Promise<SaveCounts> {
  const { facts } = reviewed;
  // By name, not slug: a renamed account keeps its original id.
  const accountId = await resolveAccountId(doc.accountName, userId);
  const meta = statementMeta(facts, doc.accountType);

  const upload = (transactionCount: number, periodStart: string, periodEnd: string): Upload => ({
    id: doc.id,
    filename: doc.filename,
    uploadDate: new Date().toISOString(),
    accountType: doc.accountType,
    accountName: doc.accountName,
    transactionCount,
    periodStart,
    periodEnd,
  });

  // The account first, the rows last: the account writes can be repeated
  // safely, so a failure anywhere leaves the document ready to review again.

  if (doc.accountType === "investment") {
    const holdings = reviewed.holdings.map((h) => ({ ...h, accountId }));
    const asOf = facts.statementDate ?? new Date().toISOString().slice(0, 10);
    if (holdings.length > 0) {
      await addHoldings(holdings, userId);
      const balance = facts.totalValue ?? holdings.reduce((sum, h) => sum + h.marketValue, 0);
      await upsertAccount(
        { id: accountId, name: doc.accountName, type: "investment", balance, currency: "CAD", ...meta },
        userId
      );
    }
    await commitReview(doc.id, userId, {
      transactions: [],
      upload: holdings.length > 0 ? upload(holdings.length, asOf, asOf) : undefined,
      result: { transactions: [], holdings, facts },
      inserted: holdings.length,
      skipped: 0,
    });
    return { inserted: holdings.length, skipped: 0 };
  }

  const owned = (t: Transaction): Transaction => ({
    ...t, uploadId: doc.id, accountName: doc.accountName, accountType: doc.accountType,
  });
  const transactions = reviewed.transactions.map(owned);
  const onStatement = [...transactions, ...reviewed.alreadyAdded.map(owned)];
  const dates = onStatement.map((t) => t.date).sort();
  const latestDate = dates[dates.length - 1];
  const totals = statementTotals(onStatement, facts, doc.accountType);
  if (doc.accountType === "credit_card") meta.paymentDue = totals.paymentDue;

  // Nothing new and no balance printed: nothing to say about the account.
  if (transactions.length > 0 || (onStatement.length > 0 && facts.closingBalance !== undefined)) {
    const balanceDate = doc.accountType === "credit_card" ? latestDate : facts.statementEndDate ?? latestDate;
    const current = await upsertAccount(
      {
        id: accountId, name: doc.accountName, type: doc.accountType, balance: totals.closing,
        currency: "CAD", balanceDate, ...meta,
      },
      userId
    );

    // Net-worth history behind the Overview sparkline. Re-importing the same
    // statement overwrites the day's point rather than adding a duplicate.
    if (balanceDate) await recordBalanceSnapshot(accountId, balanceDate, totals.closing, userId);

    // An older statement must not replace the current due date or limit — a
    // batch gets reviewed in any order — but it can fill in what's missing.
    if (!current) {
      const account = await getAccountById(accountId, userId, false);
      const { institution, cardName, mask, creditLimit, interestRate } = meta;
      const missing = Object.fromEntries(
        Object.entries({ institution, cardName, mask, creditLimit, interestRate })
          .filter(([k, v]) => v !== undefined && account?.[k as keyof Account] === undefined)
      );
      if (account && Object.keys(missing).length > 0) await updateAccountMeta(accountId, missing, userId, false);
    }
  }

  // A confirmed-recurring row marks its earlier occurrences recurring too.
  const recurring = new Map(
    transactions.filter((t) => t.isRecurring).map((t) => [`${t.description}|||${t.amount}`, t])
  );
  for (const t of recurring.values()) await propagateRecurring(t.description, t.amount, userId);

  const counts = { inserted: transactions.length, skipped: reviewed.alreadyAdded.length };
  await commitReview(doc.id, userId, {
    transactions,
    upload: transactions.length > 0 ? upload(transactions.length, dates[0], latestDate) : undefined,
    result: { transactions: onStatement, holdings: [], facts },
    ...counts,
  });
  return counts;
}
