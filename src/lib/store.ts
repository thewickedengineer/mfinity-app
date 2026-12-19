import { getSql, ensureSchema } from "./db";
import type {
  Transaction, Account, InvestmentHolding, Upload, TransactionCategory,
  BalanceSnapshot, CategoryGoal, StatementDocument, DocumentResult, DocumentNotification,
  DocumentStatus, AccountType,
} from "./types";

// Ensure tables exist before any query (no-op after first call in prod)
let schemaReady: Promise<void> | null = null;
function ready() {
  if (!schemaReady) schemaReady = ensureSchema();
  return schemaReady;
}

// ── Transactions ────────────────────────────────────────────────────────────

export async function getTransactions(userId: string, isAdmin: boolean): Promise<Transaction[]> {
  await ready();
  const sql = getSql();
  const rows = isAdmin
    ? await sql<TxRow[]>`SELECT * FROM transactions ORDER BY date DESC`
    : await sql<TxRow[]>`SELECT * FROM transactions WHERE user_id = ${userId} ORDER BY date DESC`;

  return rows.map(rowToTransaction);
}

/**
 * Which of a statement's rows an earlier statement already added.
 *
 * Counted, not just matched: a statement never duplicates itself, so two
 * identical coffees are two purchases. One matching row in the database
 * accounts for one of them. Rows are considered in the order given.
 */
export async function findAlreadyAdded(
  rows: Pick<Transaction, "id" | "date" | "description" | "amount" | "type">[],
  accountName: string,
  userId: string
): Promise<Set<string>> {
  const dates = rows.map((r) => r.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (dates.length === 0) return new Set();
  await ready();
  const sql = getSql();
  const existing = await sql<{ date: string; description: string; amount: string; type: string; n: number }[]>`
    SELECT date::text AS date, description, amount, type, COUNT(*)::int AS n FROM transactions
    WHERE user_id = ${userId} AND account_name = ${accountName}
      AND date BETWEEN ${dates[0]}::date AND ${dates[dates.length - 1]}::date
    GROUP BY 1, 2, 3, 4
  `;
  const key = (date: string, description: string, amount: number, type: string) =>
    JSON.stringify([date, description, amount.toFixed(2), type]);
  const left = new Map(existing.map((e) => [key(e.date, e.description, parseFloat(e.amount), e.type), e.n]));

  const already = new Set<string>();
  for (const r of rows) {
    const k = key(r.date, r.description, r.amount, r.type);
    const n = left.get(k) ?? 0;
    if (n > 0) {
      already.add(r.id);
      left.set(k, n - 1);
    }
  }
  return already;
}

export async function updateTransaction(
  id: string,
  patch: { category?: TransactionCategory; notes?: string; amount?: number; type?: "credit" | "debit" },
  userId: string,
  isAdmin: boolean
): Promise<void> {
  await ready();
  const sql = getSql();

  const fields: string[] = [];
  if (patch.category !== undefined) fields.push("category");
  if (patch.notes    !== undefined) fields.push("notes");
  if (patch.amount   !== undefined) fields.push("amount");
  if (patch.type     !== undefined) fields.push("type");
  if (fields.length === 0) return;

  const filter = isAdmin
    ? sql`WHERE id = ${id}`
    : sql`WHERE id = ${id} AND user_id = ${userId}`;

  // Build SET clause dynamically
  const sets = [];
  if (fields.includes("category")) sets.push(sql`category = ${patch.category!}`);
  if (fields.includes("notes"))    sets.push(sql`notes = ${patch.notes!}`);
  if (fields.includes("amount"))   sets.push(sql`amount = ${patch.amount!}`);
  if (fields.includes("type"))     sets.push(sql`type = ${patch.type!}`);

  // postgres tagged template doesn't support dynamic SET directly, so use the same
  // exhaustive approach but now includes type combinations
  if (fields.includes("type") && fields.includes("category") && fields.includes("notes") && fields.includes("amount")) {
    await sql`UPDATE transactions SET type = ${patch.type!}, category = ${patch.category!}, notes = ${patch.notes!}, amount = ${patch.amount!} ${filter}`;
  } else if (fields.includes("type") && fields.includes("category") && fields.includes("notes")) {
    await sql`UPDATE transactions SET type = ${patch.type!}, category = ${patch.category!}, notes = ${patch.notes!} ${filter}`;
  } else if (fields.includes("type") && fields.includes("category") && fields.includes("amount")) {
    await sql`UPDATE transactions SET type = ${patch.type!}, category = ${patch.category!}, amount = ${patch.amount!} ${filter}`;
  } else if (fields.includes("type") && fields.includes("notes") && fields.includes("amount")) {
    await sql`UPDATE transactions SET type = ${patch.type!}, notes = ${patch.notes!}, amount = ${patch.amount!} ${filter}`;
  } else if (fields.includes("type") && fields.includes("category")) {
    await sql`UPDATE transactions SET type = ${patch.type!}, category = ${patch.category!} ${filter}`;
  } else if (fields.includes("type") && fields.includes("notes")) {
    await sql`UPDATE transactions SET type = ${patch.type!}, notes = ${patch.notes!} ${filter}`;
  } else if (fields.includes("type") && fields.includes("amount")) {
    await sql`UPDATE transactions SET type = ${patch.type!}, amount = ${patch.amount!} ${filter}`;
  } else if (fields.includes("type")) {
    await sql`UPDATE transactions SET type = ${patch.type!} ${filter}`;
  } else if (fields.includes("category") && fields.includes("notes") && fields.includes("amount")) {
    await sql`UPDATE transactions SET category = ${patch.category!}, notes = ${patch.notes!}, amount = ${patch.amount!} ${filter}`;
  } else if (fields.includes("category") && fields.includes("notes")) {
    await sql`UPDATE transactions SET category = ${patch.category!}, notes = ${patch.notes!} ${filter}`;
  } else if (fields.includes("category") && fields.includes("amount")) {
    await sql`UPDATE transactions SET category = ${patch.category!}, amount = ${patch.amount!} ${filter}`;
  } else if (fields.includes("notes") && fields.includes("amount")) {
    await sql`UPDATE transactions SET notes = ${patch.notes!}, amount = ${patch.amount!} ${filter}`;
  } else if (fields.includes("category")) {
    await sql`UPDATE transactions SET category = ${patch.category!} ${filter}`;
  } else if (fields.includes("notes")) {
    await sql`UPDATE transactions SET notes = ${patch.notes!} ${filter}`;
  } else if (fields.includes("amount")) {
    await sql`UPDATE transactions SET amount = ${patch.amount!} ${filter}`;
  }
}

type TxRow = {
  id: string; date: Date; description: string; amount: string;
  type: string; category: string; account_type: string; account_name: string;
  upload_id: string; notes: string | null; is_recurring: boolean;
  confidence: string | null; needs_review: boolean | null;
};

function rowToTransaction(row: TxRow): Transaction {
  return {
    id: row.id,
    date: row.date instanceof Date ? row.date.toISOString().split("T")[0] : String(row.date),
    description: row.description,
    amount: parseFloat(row.amount),
    type: row.type as "credit" | "debit",
    category: row.category as Transaction["category"],
    accountType: row.account_type as Transaction["accountType"],
    accountName: row.account_name,
    uploadId: row.upload_id,
    notes: row.notes ?? undefined,
    isRecurring: row.is_recurring ?? false,
    confidence: row.confidence !== null && row.confidence !== undefined ? parseFloat(row.confidence) : undefined,
    needsReview: row.needs_review ?? false,
  };
}

export async function deleteTransaction(id: string, userId: string, isAdmin: boolean): Promise<void> {
  await ready();
  const sql = getSql();
  if (isAdmin) {
    await sql`DELETE FROM transactions WHERE id = ${id}`;
  } else {
    await sql`DELETE FROM transactions WHERE id = ${id} AND user_id = ${userId}`;
  }
}

// ── Recurring detection ─────────────────────────────────────────────────────

/**
 * For each candidate transaction, check existing DB history and the candidate
 * batch itself to determine which ones belong to a recurring pattern.
 * Criteria: >= 2 prior occurrences (same description + amount) where the two
 * most-recent prior dates are within 90 days of each other, OR any prior
 * occurrence is already marked recurring.
 */
export async function detectRecurringIds(
  candidates: Array<{ id: string; description: string; amount: number; date: string }>,
  userId: string
): Promise<Set<string>> {
  if (candidates.length === 0) return new Set();
  await ready();
  const sql = getSql();
  const recurringIds = new Set<string>();

  for (const c of candidates) {
    const dbMatches = await sql<{ date: Date | string; is_recurring: boolean }[]>`
      SELECT date, is_recurring FROM transactions
      WHERE user_id = ${userId}
        AND description = ${c.description}
        AND amount = ${c.amount}
      ORDER BY date DESC
    `;

    if (dbMatches.some((m) => m.is_recurring)) {
      recurringIds.add(c.id);
      continue;
    }

    // Siblings in the current batch (same description+amount, excluding self)
    const batchSiblingDates = candidates
      .filter((o) => o.id !== c.id && o.description === c.description && o.amount === c.amount)
      .map((o) => new Date(o.date).getTime());

    const allOtherDates = [
      ...dbMatches.map((m) => new Date(m.date instanceof Date ? m.date.toISOString() : m.date).getTime()),
      ...batchSiblingDates,
    ].sort((a, b) => b - a); // descending (most recent first)

    if (allOtherDates.length >= 2) {
      const diffDays = (allOtherDates[0] - allOtherDates[1]) / (1000 * 60 * 60 * 24);
      if (diffDays <= 90) recurringIds.add(c.id);
    }
  }

  return recurringIds;
}

export interface RecurringGroup {
  description: string;
  amount: number;
  type: "credit" | "debit";
  category: string;
  pattern: "weekly" | "biweekly" | "monthly";
  lastDate: string;
  nextExpected: string;
  occurrences: number;
}

/**
 * Returns a deduplicated summary of recurring transactions, grouped by
 * (description, amount, type) with their detected cadence pattern.
 */
export async function getRecurringSummary(userId: string, isAdmin: boolean): Promise<RecurringGroup[]> {
  await ready();
  const sql = getSql();

  const rows = isAdmin
    ? await sql<TxRow[]>`SELECT * FROM transactions WHERE is_recurring = true ORDER BY date ASC`
    : await sql<TxRow[]>`SELECT * FROM transactions WHERE is_recurring = true AND user_id = ${userId} ORDER BY date ASC`;

  // Group by description + amount + type
  const groups = new Map<string, TxRow[]>();
  for (const row of rows) {
    const key = `${row.description}|||${row.amount}|||${row.type}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }

  const result: RecurringGroup[] = [];

  for (const groupRows of groups.values()) {
    if (groupRows.length < 2) continue;

    const dates = groupRows
      .map((r) => {
        const d = r.date instanceof Date ? r.date : new Date(r.date as unknown as string);
        return d.getTime();
      })
      .sort((a, b) => a - b);

    // Average gap in days between consecutive occurrences
    let totalGap = 0;
    for (let i = 1; i < dates.length; i++) totalGap += (dates[i] - dates[i - 1]) / 86400000;
    const avgGap = totalGap / (dates.length - 1);

    let pattern: "weekly" | "biweekly" | "monthly";
    let nextGap: number;
    if (avgGap <= 9) { pattern = "weekly"; nextGap = 7; }
    else if (avgGap <= 18) { pattern = "biweekly"; nextGap = 14; }
    else { pattern = "monthly"; nextGap = Math.round(avgGap); }

    const last = groupRows[groupRows.length - 1];
    const lastDate = (last.date instanceof Date ? last.date : new Date(last.date as unknown as string))
      .toISOString().split("T")[0];
    const nextExpected = new Date(dates[dates.length - 1] + nextGap * 86400000)
      .toISOString().split("T")[0];

    result.push({
      description: last.description,
      amount: parseFloat(last.amount),
      type: last.type as "credit" | "debit",
      category: last.category,
      pattern,
      lastDate,
      nextExpected,
      occurrences: groupRows.length,
    });
  }

  const order = { monthly: 0, biweekly: 1, weekly: 2 };
  return result.sort((a, b) =>
    order[a.pattern] !== order[b.pattern]
      ? order[a.pattern] - order[b.pattern]
      : b.amount - a.amount
  );
}

/**
 * Mark all transactions matching description+amount for this user as recurring.
 * Called after confirming an upload when a transaction is identified as recurring.
 */
export async function propagateRecurring(
  description: string,
  amount: number,
  userId: string
): Promise<void> {
  await ready();
  const sql = getSql();
  await sql`
    UPDATE transactions SET is_recurring = true
    WHERE user_id = ${userId}
      AND description = ${description}
      AND amount = ${amount}
  `;
}

/**
 * Toggle the recurring flag on a single transaction.
 * When marking as recurring, also propagates to all matching transactions.
 * When unmarking, only affects the single transaction.
 */
export async function setTransactionRecurring(
  id: string,
  isRecurring: boolean,
  userId: string,
  isAdmin: boolean
): Promise<void> {
  await ready();
  const sql = getSql();

  if (isAdmin) {
    await sql`UPDATE transactions SET is_recurring = ${isRecurring} WHERE id = ${id}`;
  } else {
    await sql`UPDATE transactions SET is_recurring = ${isRecurring} WHERE id = ${id} AND user_id = ${userId}`;
  }

  // Propagate to all matching transactions when marking as recurring
  if (isRecurring) {
    const rows = await sql<{ description: string; amount: string }[]>`
      SELECT description, amount FROM transactions WHERE id = ${id}
    `;
    if (rows.length > 0) {
      await propagateRecurring(rows[0].description, parseFloat(rows[0].amount), userId);
    }
  }
}

export async function clearAccountTransactions(
  accountName: string,
  month: string, // YYYY-MM
  userId: string,
  isAdmin: boolean
): Promise<number> {
  await ready();
  const sql = getSql();
  const monthStart = `${month}-01`;
  const [year, m] = month.split("-").map(Number);
  const nextMonth = m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;

  const rows = isAdmin
    ? await sql<{ id: string }[]>`
        DELETE FROM transactions
        WHERE account_name = ${accountName}
          AND date >= ${monthStart}::date
          AND date < ${nextMonth}::date
        RETURNING id`
    : await sql<{ id: string }[]>`
        DELETE FROM transactions
        WHERE account_name = ${accountName}
          AND date >= ${monthStart}::date
          AND date < ${nextMonth}::date
          AND user_id = ${userId}
        RETURNING id`;

  if (rows.length > 0) {
    await recalculateAccountBalance(accountName, userId, isAdmin);
  }

  return rows.length;
}

// Recompute an account's balance from its remaining transactions and persist it.
export async function recalculateAccountBalance(
  accountName: string,
  userId: string,
  isAdmin: boolean
): Promise<number> {
  await ready();
  const sql = getSql();

  // Fetch account type from the accounts table
  const accRows = isAdmin
    ? await sql<{ id: string; type: string }[]>`
        SELECT id, type FROM accounts WHERE name = ${accountName} LIMIT 1`
    : await sql<{ id: string; type: string }[]>`
        SELECT id, type FROM accounts WHERE name = ${accountName} AND user_id = ${userId} LIMIT 1`;

  if (accRows.length === 0) return 0;
  const { id: accountId, type: accountType } = accRows[0];

  if (accountType === "investment") return 0; // investment balance comes from holdings

  // Sum remaining transactions for this account
  const txRows = isAdmin
    ? await sql<{ type: string; amount: string }[]>`
        SELECT type, amount FROM transactions WHERE account_name = ${accountName}`
    : await sql<{ type: string; amount: string }[]>`
        SELECT type, amount FROM transactions WHERE account_name = ${accountName} AND user_id = ${userId}`;

  const credits = txRows.filter((r) => r.type === "credit").reduce((s, r) => s + parseFloat(r.amount), 0);
  const debits  = txRows.filter((r) => r.type === "debit").reduce((s, r) => s + parseFloat(r.amount), 0);

  // CC balance = amount spent − amount paid (positive = still owed, capped at 0 if overpaid)
  // Non-CC balance = credits − debits (money in minus money out)
  let balance = accountType === "credit_card" ? debits - credits : credits - debits;
  if (accountType === "credit_card" && balance < 0) balance = 0;

  await sql`UPDATE accounts SET balance = ${balance} WHERE id = ${accountId}`;

  return balance;
}

// Recalculate balances for every non-investment account belonging to the user (or all users if admin).
export async function recalculateAllAccountBalances(userId: string, isAdmin: boolean): Promise<void> {
  await ready();
  const sql = getSql();

  const accounts = isAdmin
    ? await sql<{ name: string; type: string }[]>`SELECT name, type FROM accounts WHERE type != 'investment'`
    : await sql<{ name: string; type: string }[]>`SELECT name, type FROM accounts WHERE user_id = ${userId} AND type != 'investment'`;

  for (const acc of accounts) {
    await recalculateAccountBalance(acc.name, userId, isAdmin);
  }
}

// ── Accounts ────────────────────────────────────────────────────────────────

type AccountRow = {
  id: string; name: string; type: string; balance: string;
  currency: string; balance_date: string | null;
  institution: string | null; card_name: string | null; mask: string | null;
  credit_limit: string | null; statement_close_date: Date | string | null;
  payment_due: string | null; payment_due_date: Date | string | null; minimum_payment: string | null;
  interest_rate: string | null;
};

function isoDate(v: Date | string | null): string | undefined {
  if (!v) return undefined;
  return (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
}

function rowToAccount(r: AccountRow): Account {
  const type = r.type as Account["type"];
  const rawBalance = parseFloat(r.balance);
  // Credit card balances are liabilities — always display as non-positive
  const balance = type === "credit_card" ? -Math.abs(rawBalance) : rawBalance;
  return {
    id: r.id,
    name: r.name,
    type,
    balance,
    currency: r.currency,
    balanceDate: r.balance_date ?? undefined,
    institution: r.institution ?? undefined,
    cardName: r.card_name ?? undefined,
    mask: r.mask ?? undefined,
    creditLimit: r.credit_limit !== null ? parseFloat(r.credit_limit) : undefined,
    statementCloseDate: isoDate(r.statement_close_date),
    paymentDue: r.payment_due !== null ? parseFloat(r.payment_due) : undefined,
    paymentDueDate: isoDate(r.payment_due_date),
    minimumPayment: r.minimum_payment !== null ? parseFloat(r.minimum_payment) : undefined,
    interestRate: r.interest_rate !== null ? parseFloat(r.interest_rate) : undefined,
  };
}

export async function getAccountById(
  accountId: string,
  userId: string,
  isAdmin: boolean
): Promise<Account | null> {
  await ready();
  const sql = getSql();
  const rows = isAdmin
    ? await sql<AccountRow[]>`SELECT * FROM accounts WHERE id = ${accountId} LIMIT 1`
    : await sql<AccountRow[]>`SELECT * FROM accounts WHERE id = ${accountId} AND user_id = ${userId} LIMIT 1`;
  if (rows.length === 0) return null;
  return rowToAccount(rows[0]);
}

// Kept for backwards compatibility — resolves name to id then delegates
export async function getAccountByName(
  accountName: string,
  userId: string,
  isAdmin: boolean
): Promise<Account | null> {
  const accountId = accountName.toLowerCase().replace(/\s+/g, "-");
  return getAccountById(accountId, userId, isAdmin);
}

export async function getAccounts(userId: string, isAdmin: boolean): Promise<Account[]> {
  await ready();
  const sql = getSql();
  const rows = isAdmin
    ? await sql<AccountRow[]>`SELECT * FROM accounts ORDER BY name`
    : await sql<AccountRow[]>`SELECT * FROM accounts WHERE user_id = ${userId} ORDER BY name`;

  return rows.map(rowToAccount);
}

/**
 * Writes an account's balance and statement metadata.
 *
 * Returns false when the row was left alone because it already holds a newer
 * statement — the caller may still want to apply the metadata, which is not
 * balance-sensitive, via `updateAccountMeta`.
 */
export async function upsertAccount(account: Account, userId: string): Promise<boolean> {
  await ready();
  const sql = getSql();

  const result = await sql`
    INSERT INTO accounts (
      id, name, type, balance, currency, user_id, balance_date,
      institution, card_name, mask, credit_limit, statement_close_date,
      payment_due, payment_due_date, minimum_payment, interest_rate
    )
    VALUES (
      ${account.id}, ${account.name}, ${account.type}, ${account.balance},
      ${account.currency}, ${userId}, ${account.balanceDate ?? null},
      ${account.institution ?? null}, ${account.cardName ?? null}, ${account.mask ?? null},
      ${account.creditLimit ?? null}, ${account.statementCloseDate ?? null},
      ${account.paymentDue ?? null}, ${account.paymentDueDate ?? null},
      ${account.minimumPayment ?? null}, ${account.interestRate ?? null}
    )
    ON CONFLICT (id) DO UPDATE
      SET name     = EXCLUDED.name,
          type     = EXCLUDED.type,
          currency = EXCLUDED.currency,
          balance      = EXCLUDED.balance,
          balance_date = EXCLUDED.balance_date,
          -- Belongs to the balance: a newer import without one (a CSV) must
          -- not leave an older statement's amount standing beside it.
          payment_due  = EXCLUDED.payment_due,
          -- Statement parsing fills these where it can; the account card fills
          -- the rest by hand. COALESCE keeps a hand-entered value when the
          -- statement is silent, so a CSV import (which carries none of this)
          -- never blanks the card.
          institution          = COALESCE(EXCLUDED.institution,          accounts.institution),
          card_name            = COALESCE(EXCLUDED.card_name,            accounts.card_name),
          mask                 = COALESCE(EXCLUDED.mask,                 accounts.mask),
          credit_limit         = COALESCE(EXCLUDED.credit_limit,         accounts.credit_limit),
          statement_close_date = COALESCE(EXCLUDED.statement_close_date, accounts.statement_close_date),
          payment_due_date     = COALESCE(EXCLUDED.payment_due_date,     accounts.payment_due_date),
          minimum_payment      = COALESCE(EXCLUDED.minimum_payment,      accounts.minimum_payment),
          interest_rate        = COALESCE(EXCLUDED.interest_rate,        accounts.interest_rate)
      -- Re-importing an older statement must not roll the account back, so for
      -- the balance-bearing types an out-of-date row is dropped outright rather
      -- than applied column by column. Investment accounts carry no statement
      -- date and always take the latest value.
      WHERE accounts.balance_date IS NULL
         OR EXCLUDED.balance_date IS NULL
         OR EXCLUDED.balance_date >= accounts.balance_date
         OR EXCLUDED.type NOT IN ('chequing', 'savings', 'credit_card')
  `;

  return result.count > 0;
}

// ── Holdings ────────────────────────────────────────────────────────────────

export async function getHoldings(userId: string, isAdmin: boolean): Promise<InvestmentHolding[]> {
  await ready();
  const sql = getSql();
  const rows = isAdmin
    ? await sql<HoldingRow[]>`SELECT * FROM holdings ORDER BY market_value DESC`
    : await sql<HoldingRow[]>`SELECT * FROM holdings WHERE user_id = ${userId} ORDER BY market_value DESC`;

  return rows.map((r) => ({
    id: r.id,
    symbol: r.symbol,
    name: r.name,
    quantity: parseFloat(r.quantity),
    avgCost: parseFloat(r.avg_cost),
    currentPrice: parseFloat(r.current_price),
    marketValue: parseFloat(r.market_value),
    gainLoss: parseFloat(r.gain_loss),
    accountId: r.account_id,
  }));
}

export async function addHoldings(holdings: InvestmentHolding[], userId: string): Promise<void> {
  if (holdings.length === 0) return;
  await ready();
  const sql = getSql();
  for (const h of holdings) {
    await sql`
      INSERT INTO holdings (id, symbol, name, quantity, avg_cost, current_price, market_value, gain_loss, account_id, user_id)
      VALUES (${h.id}, ${h.symbol}, ${h.name}, ${h.quantity}, ${h.avgCost}, ${h.currentPrice}, ${h.marketValue}, ${h.gainLoss}, ${h.accountId}, ${userId})
      ON CONFLICT (id) DO NOTHING
    `;
  }
}

type HoldingRow = {
  id: string; symbol: string; name: string; quantity: string;
  avg_cost: string; current_price: string; market_value: string;
  gain_loss: string; account_id: string;
};

// ── Uploads ─────────────────────────────────────────────────────────────────

export async function getUploads(userId: string, isAdmin: boolean): Promise<Upload[]> {
  await ready();
  const sql = getSql();
  const rows = isAdmin
    ? await sql<UploadRow[]>`SELECT * FROM uploads ORDER BY upload_date DESC`
    : await sql<UploadRow[]>`SELECT * FROM uploads WHERE user_id = ${userId} ORDER BY upload_date DESC`;

  return rows.map((r) => ({
    id: r.id,
    filename: r.filename,
    uploadDate: r.upload_date.toISOString(),
    accountType: r.account_type as Upload["accountType"],
    accountName: r.account_name,
    transactionCount: r.transaction_count,
    periodStart: r.period_start,
    periodEnd: r.period_end,
  }));
}

type UploadRow = {
  id: string; filename: string; upload_date: Date; account_type: string;
  account_name: string; transaction_count: number; period_start: string; period_end: string;
};

// ── Account metadata ────────────────────────────────────────────────────────

export interface AccountMetaPatch {
  institution?: string | null;
  cardName?: string | null;
  mask?: string | null;
  creditLimit?: number | null;
  statementCloseDate?: string | null;
  paymentDueDate?: string | null;
  minimumPayment?: number | null;
  interestRate?: number | null;
}

/**
 * Updates the card/bank details the Accounts screens display. Statement parsing
 * fills these where it can; this is the manual path for everything else
 * (CSV imports carry none of it).
 */
export async function updateAccountMeta(
  accountId: string,
  patch: AccountMetaPatch,
  userId: string,
  isAdmin: boolean
): Promise<Account | null> {
  await ready();
  const sql = getSql();

  const columns: Record<string, string> = {
    institution: "institution",
    cardName: "card_name",
    mask: "mask",
    creditLimit: "credit_limit",
    statementCloseDate: "statement_close_date",
    paymentDueDate: "payment_due_date",
    minimumPayment: "minimum_payment",
    interestRate: "interest_rate",
  };

  for (const [key, column] of Object.entries(columns)) {
    const value = patch[key as keyof AccountMetaPatch];
    if (value === undefined) continue;
    if (isAdmin) {
      await sql`UPDATE accounts SET ${sql(column)} = ${value} WHERE id = ${accountId}`;
    } else {
      await sql`UPDATE accounts SET ${sql(column)} = ${value} WHERE id = ${accountId} AND user_id = ${userId}`;
    }
  }

  return getAccountById(accountId, userId, isAdmin);
}

/** Names that differ only in case or spacing are the same account (matches the import screen). */
const accountKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The id a statement for `accountName` belongs to.
 *
 * An account keeps its id when renamed, so the id can't be derived from the
 * name: look the name up first. A new account takes the name's slug, with a
 * suffix when that id is already held — by a renamed account, or another user's
 * (ids are global, and `upsertAccount` would otherwise write over that row).
 */
export async function resolveAccountId(accountName: string, userId: string): Promise<string> {
  await ready();
  const sql = getSql();
  const [own] = await sql<{ id: string }[]>`
    SELECT id FROM accounts
    WHERE user_id = ${userId} AND lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = ${accountKey(accountName)}
    ORDER BY id LIMIT 1
  `;
  if (own) return own.id;

  const base = accountName.trim().toLowerCase().replace(/\s+/g, "-");
  const taken = new Set(
    (await sql<{ id: string }[]>`SELECT id FROM accounts WHERE id = ${base} OR starts_with(id, ${`${base}-`})`)
      .map((r) => r.id)
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

export class AccountNameTaken extends Error {}

/** What the account details editor may change. */
export interface AccountDetailsPatch {
  name?: string;
  type?: AccountType;
  institution?: string | null;
  cardName?: string | null;
}

/**
 * Renames, re-types or relabels an account. Transactions, uploads and queued
 * statements refer to an account by name and type rather than by id, so a
 * change to either is carried onto them in the same transaction — otherwise the
 * account would lose its history and its balance recalculation.
 */
export async function updateAccountDetails(
  accountId: string,
  patch: AccountDetailsPatch,
  userId: string,
  isAdmin: boolean
): Promise<Account | null> {
  await ready();
  type Row = { id: string; name: string; type: string; institution: string | null; card_name: string | null; user_id: string | null };

  // Only `tx` may be used inside: the pool holds one connection.
  const found = await getSql().begin(async (tx) => {
    const [acc] = isAdmin
      ? await tx<Row[]>`SELECT id, name, type, institution, card_name, user_id FROM accounts WHERE id = ${accountId} FOR UPDATE`
      : await tx<Row[]>`SELECT id, name, type, institution, card_name, user_id FROM accounts WHERE id = ${accountId} AND user_id = ${userId} FOR UPDATE`;
    if (!acc) return false;

    const owner = acc.user_id;
    const name = patch.name ?? acc.name;
    const type = patch.type ?? acc.type;
    const institution = patch.institution === undefined ? acc.institution : patch.institution;
    const cardName = patch.cardName === undefined ? acc.card_name : patch.cardName;

    const renamed = accountKey(name) !== accountKey(acc.name);
    if (renamed) {
      const [clash] = await tx<{ id: string }[]>`
        SELECT id FROM accounts
        WHERE user_id IS NOT DISTINCT FROM ${owner} AND id <> ${acc.id}
          AND lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = ${accountKey(name)}
        LIMIT 1
      `;
      if (clash) throw new AccountNameTaken(`You already have an account called "${name}"`);
    }

    await tx`
      UPDATE accounts
      SET name = ${name}, type = ${type}, institution = ${institution}, card_name = ${cardName}
      WHERE id = ${acc.id}
    `;

    if (name !== acc.name || type !== acc.type) {
      // Matched on the normalised old name: statements typed with different
      // case or spacing all landed on this one account.
      const oldKey = accountKey(acc.name);
      for (const table of ["transactions", "uploads", "statement_documents"] as const) {
        await tx`
          UPDATE ${tx(table)} SET account_name = ${name}, account_type = ${type}
          WHERE user_id IS NOT DISTINCT FROM ${owner}
            AND lower(regexp_replace(btrim(account_name), '\\s+', ' ', 'g')) = ${oldKey}
        `;
      }
    }
    return true;
  });

  return found ? getAccountById(accountId, userId, isAdmin) : null;
}

// ── Balance snapshots ───────────────────────────────────────────────────────

/** Records an account's balance for a day. Re-importing the same statement
 *  overwrites the day's point rather than adding a duplicate. */
export async function recordBalanceSnapshot(
  accountId: string,
  asOf: string,
  balance: number,
  userId: string
): Promise<void> {
  await ready();
  const sql = getSql();
  await sql`
    INSERT INTO balance_snapshots (id, user_id, account_id, as_of, balance)
    VALUES (${`${userId}:${accountId}:${asOf}`}, ${userId}, ${accountId}, ${asOf}, ${balance})
    ON CONFLICT (user_id, account_id, as_of) DO UPDATE SET balance = EXCLUDED.balance
  `;
}

export async function getBalanceSnapshots(userId: string, isAdmin: boolean): Promise<BalanceSnapshot[]> {
  await ready();
  const sql = getSql();
  type Row = { account_id: string; as_of: Date | string; balance: string };
  const rows = isAdmin
    ? await sql<Row[]>`SELECT account_id, as_of, balance FROM balance_snapshots ORDER BY as_of ASC`
    : await sql<Row[]>`SELECT account_id, as_of, balance FROM balance_snapshots WHERE user_id = ${userId} ORDER BY as_of ASC`;

  return rows.map((r) => ({
    accountId: r.account_id,
    asOf: (r.as_of instanceof Date ? r.as_of.toISOString() : String(r.as_of)).slice(0, 10),
    balance: parseFloat(r.balance),
  }));
}

// ── Category goals ──────────────────────────────────────────────────────────

export async function getCategoryGoals(userId: string, isAdmin: boolean): Promise<CategoryGoal[]> {
  await ready();
  const sql = getSql();
  type Row = { id: string; category: string; monthly_cap: string; note: string | null };
  const rows = isAdmin
    ? await sql<Row[]>`SELECT id, category, monthly_cap, note FROM category_goals ORDER BY monthly_cap DESC`
    : await sql<Row[]>`SELECT id, category, monthly_cap, note FROM category_goals WHERE user_id = ${userId} ORDER BY monthly_cap DESC`;

  return rows.map((r) => ({
    id: r.id,
    category: r.category as TransactionCategory,
    monthlyCap: parseFloat(r.monthly_cap),
    note: r.note ?? undefined,
  }));
}

export async function upsertCategoryGoal(
  goal: { category: TransactionCategory; monthlyCap: number; note?: string },
  userId: string
): Promise<void> {
  await ready();
  const sql = getSql();
  await sql`
    INSERT INTO category_goals (id, user_id, category, monthly_cap, note)
    VALUES (${`${userId}:${goal.category}`}, ${userId}, ${goal.category}, ${goal.monthlyCap}, ${goal.note ?? null})
    ON CONFLICT (user_id, category) DO UPDATE
      SET monthly_cap = EXCLUDED.monthly_cap,
          note        = EXCLUDED.note
  `;
}

export async function deleteCategoryGoal(
  category: TransactionCategory,
  userId: string,
  isAdmin: boolean
): Promise<void> {
  await ready();
  const sql = getSql();
  if (isAdmin) {
    await sql`DELETE FROM category_goals WHERE category = ${category}`;
  } else {
    await sql`DELETE FROM category_goals WHERE category = ${category} AND user_id = ${userId}`;
  }
}

// ── Statement queue ─────────────────────────────────────────────────────────
//
// Scoped to the owner even for admins: these are other people's bank
// statements, and a queue is only meaningful to whoever uploaded it.
//
// Each status change writes its notification in the same statement, so the
// two can't disagree.

type DocumentRow = {
  id: string; filename: string; file_size: number; account_name: string; account_type: string;
  status: string; error: string | null; row_count: number | null; inserted_count: number | null;
  skipped_count: number | null; created_at: Date; status_at: Date;
};

function rowToDocument(r: DocumentRow): StatementDocument {
  return {
    id: r.id,
    filename: r.filename,
    fileSize: r.file_size,
    accountName: r.account_name,
    accountType: r.account_type as AccountType,
    status: r.status as DocumentStatus,
    error: r.error ?? undefined,
    rowCount: r.row_count ?? undefined,
    insertedCount: r.inserted_count ?? undefined,
    skippedCount: r.skipped_count ?? undefined,
    createdAt: r.created_at.toISOString(),
    statusAt: r.status_at.toISOString(),
  };
}

export async function addDocument(
  doc: { id: string; filename: string; content: Buffer; accountName: string; accountType: AccountType },
  userId: string
): Promise<StatementDocument> {
  await ready();
  const sql = getSql();
  const rows = await sql<DocumentRow[]>`
    WITH doc AS (
      INSERT INTO statement_documents (id, user_id, filename, file_size, content, account_name, account_type)
      VALUES (${doc.id}, ${userId}, ${doc.filename}, ${doc.content.length}, ${doc.content}, ${doc.accountName}, ${doc.accountType})
      RETURNING *
    ), note AS (
      INSERT INTO document_notifications (id, user_id, document_id, filename, status)
      SELECT gen_random_uuid()::text, user_id, id, filename, status FROM doc
    )
    SELECT id, filename, file_size, account_name, account_type, status, error, row_count,
           inserted_count, skipped_count, created_at, status_at FROM doc
  `;
  return rowToDocument(rows[0]);
}

export async function getDocuments(userId: string): Promise<StatementDocument[]> {
  await ready();
  const sql = getSql();
  const rows = await sql<DocumentRow[]>`
    SELECT id, filename, file_size, account_name, account_type, status, error, row_count,
           inserted_count, skipped_count, created_at, status_at
    FROM statement_documents WHERE user_id = ${userId} ORDER BY seq DESC LIMIT 200
  `;
  return rows.map(rowToDocument);
}

export async function getDocument(
  id: string,
  userId: string
): Promise<{ document: StatementDocument; result: DocumentResult | null } | null> {
  await ready();
  const sql = getSql();
  const rows = await sql<(DocumentRow & { result: DocumentResult | null })[]>`
    SELECT id, filename, file_size, account_name, account_type, status, error, row_count,
           inserted_count, skipped_count, created_at, status_at, result
    FROM statement_documents WHERE id = ${id} AND user_id = ${userId}
  `;
  return rows.length ? { document: rowToDocument(rows[0]), result: rows[0].result } : null;
}

export interface ClaimedDocument {
  id: string;
  filename: string;
  content: Buffer;
  accountName: string;
  accountType: AccountType;
  /** Proves this worker still owns the document when it reports back. */
  claimToken: string;
}

/** Takes the oldest pending document. Null when there is none, or one is
 *  already being read. */
export async function claimNextDocument(userId: string, claimToken: string): Promise<ClaimedDocument | null> {
  await ready();
  const sql = getSql();
  try {
    const rows = await sql<{ id: string; filename: string; content: Buffer; account_name: string; account_type: string }[]>`
      WITH next AS (
        SELECT id FROM statement_documents
        WHERE user_id = ${userId} AND status = 'pending'
        ORDER BY seq LIMIT 1 FOR UPDATE SKIP LOCKED
      ), claimed AS (
        UPDATE statement_documents d
        SET status = 'processing', status_at = NOW(), heartbeat_at = NOW(),
            attempts = attempts + 1, claim_token = ${claimToken}, error = NULL
        FROM next WHERE d.id = next.id
        RETURNING d.*
      ), note AS (
        INSERT INTO document_notifications (id, user_id, document_id, filename, status)
        SELECT gen_random_uuid()::text, user_id, id, filename, status FROM claimed
      )
      SELECT id, filename, content, account_name, account_type FROM claimed
    `;
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: r.id, filename: r.filename, content: r.content, accountName: r.account_name,
      accountType: r.account_type as AccountType, claimToken,
    };
  } catch (err) {
    // idx_documents_one_processing: another worker is already on one.
    if ((err as { code?: string }).code === "23505") return null;
    throw err;
  }
}

export async function heartbeatDocument(id: string, claimToken: string): Promise<void> {
  const sql = getSql();
  await sql`
    UPDATE statement_documents SET heartbeat_at = NOW()
    WHERE id = ${id} AND claim_token = ${claimToken} AND status = 'processing'
  `;
}

/** False when the document was removed, or handed to another worker, meanwhile. */
export async function completeDocument(
  id: string,
  claimToken: string,
  result: DocumentResult
): Promise<boolean> {
  const sql = getSql();
  const rowCount = result.transactions.length || result.holdings.length;
  const rows = await sql`
    WITH done AS (
      UPDATE statement_documents
      SET status = 'processed', status_at = NOW(), claim_token = NULL,
          result = ${sql.json(result as never)}, row_count = ${rowCount}
      WHERE id = ${id} AND claim_token = ${claimToken} AND status = 'processing'
      RETURNING id, user_id, filename, status
    ), note AS (
      INSERT INTO document_notifications (id, user_id, document_id, filename, status)
      SELECT gen_random_uuid()::text, user_id, id, filename, status FROM done
    )
    SELECT id FROM done
  `;
  return rows.length > 0;
}

export async function failDocument(id: string, claimToken: string, error: string): Promise<void> {
  const sql = getSql();
  await sql`
    WITH done AS (
      UPDATE statement_documents
      SET status = 'failed', status_at = NOW(), claim_token = NULL, error = ${error.slice(0, 500)}
      WHERE id = ${id} AND claim_token = ${claimToken} AND status = 'processing'
      RETURNING id, user_id, filename, status
    )
    INSERT INTO document_notifications (id, user_id, document_id, filename, status)
    SELECT gen_random_uuid()::text, user_id, id, filename, status FROM done
  `;
}

/**
 * Puts back documents whose worker died mid-read (a server restart, a killed
 * function). After three tries one is failed instead, so a file that crashes
 * the reader can't hold up the queue forever.
 */
export async function requeueStaleDocuments(userId: string): Promise<void> {
  await ready();
  const sql = getSql();
  await sql`
    WITH stale AS (
      UPDATE statement_documents
      SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'pending' END,
          status_at = NOW(), claim_token = NULL,
          error = CASE WHEN attempts >= 3 THEN 'Reading was interrupted three times.' ELSE NULL END
      WHERE user_id = ${userId} AND status = 'processing'
        AND heartbeat_at < NOW() - INTERVAL '2 minutes'
      RETURNING id, user_id, filename, status
    )
    INSERT INTO document_notifications (id, user_id, document_id, filename, status)
    SELECT gen_random_uuid()::text, user_id, id, filename, status FROM stale
  `;
}

export async function retryDocument(id: string, userId: string): Promise<boolean> {
  await ready();
  const sql = getSql();
  const rows = await sql`
    WITH again AS (
      UPDATE statement_documents
      SET status = 'pending', status_at = NOW(), error = NULL, attempts = 0
      WHERE id = ${id} AND user_id = ${userId} AND status = 'failed'
      RETURNING id, user_id, filename, status
    ), note AS (
      INSERT INTO document_notifications (id, user_id, document_id, filename, status)
      SELECT gen_random_uuid()::text, user_id, id, filename, status FROM again
    )
    SELECT id FROM again
  `;
  return rows.length > 0;
}

/** Someone (another tab, a double click) reviewed it first. */
export class AlreadyReviewed extends Error {}

/**
 * Saves a reviewed document's rows and moves it to reviewed, all or nothing.
 *
 * Every row given is saved: the user has reviewed it, and what earlier
 * statements already added was left out before this. The row lock and status
 * check are what stop a repeated save from adding them twice.
 */
export async function commitReview(
  documentId: string,
  userId: string,
  review: { transactions: Transaction[]; upload?: Upload; result: DocumentResult; inserted: number; skipped: number }
): Promise<void> {
  await ready();
  const { transactions, upload, result, inserted, skipped } = review;
  // Only `tx` may be used inside: the pool holds one connection.
  await getSql().begin(async (tx) => {
    const [doc] = await tx<{ status: string }[]>`
      SELECT status FROM statement_documents WHERE id = ${documentId} AND user_id = ${userId} FOR UPDATE
    `;
    if (doc?.status !== "processed") throw new AlreadyReviewed("This statement has already been reviewed");

    // Chunked to stay under Postgres's 65,535 parameters per statement.
    for (let i = 0; i < transactions.length; i += 500) {
      const rows = transactions.slice(i, i + 500).map((t) => ({
        id: t.id, date: t.date, description: t.description, amount: t.amount, type: t.type,
        category: t.category, account_type: t.accountType, account_name: t.accountName,
        upload_id: t.uploadId, notes: t.notes ?? null, user_id: userId,
        is_recurring: t.isRecurring ?? false, confidence: t.confidence ?? null,
        needs_review: t.needsReview ?? false,
      }));
      await tx`INSERT INTO transactions ${tx(rows)}`;
    }
    if (upload) {
      await tx`
        INSERT INTO uploads (id, filename, upload_date, account_type, account_name, transaction_count, period_start, period_end, user_id)
        VALUES (${upload.id}, ${upload.filename}, ${upload.uploadDate}, ${upload.accountType}, ${upload.accountName},
                ${upload.transactionCount}, ${upload.periodStart}, ${upload.periodEnd}, ${userId})
      `;
    }
    await tx`
      WITH done AS (
        UPDATE statement_documents
        SET status = 'reviewed', status_at = NOW(), result = ${tx.json(result as never)},
            inserted_count = ${inserted}, skipped_count = ${skipped}
        WHERE id = ${documentId}
        RETURNING id, user_id, filename, status
      )
      INSERT INTO document_notifications (id, user_id, document_id, filename, status)
      SELECT gen_random_uuid()::text, user_id, id, filename, status FROM done
    `;
  });
}

/** Removes the document, its file and its notifications. Anything a review
 *  already saved stays. */
export async function deleteDocument(id: string, userId: string): Promise<boolean> {
  await ready();
  const sql = getSql();
  const rows = await sql`DELETE FROM statement_documents WHERE id = ${id} AND user_id = ${userId} RETURNING id`;
  return rows.length > 0;
}

export async function getNotifications(
  userId: string
): Promise<{ notifications: DocumentNotification[]; unread: number }> {
  await ready();
  const sql = getSql();
  type Row = { id: string; document_id: string; filename: string; status: string; created_at: Date; read_at: Date | null };
  const rows = await sql<Row[]>`
    SELECT id, document_id, filename, status, created_at, read_at
    FROM document_notifications WHERE user_id = ${userId} ORDER BY seq DESC LIMIT 40
  `;
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT COUNT(*)::int AS count FROM document_notifications WHERE user_id = ${userId} AND read_at IS NULL
  `;
  return {
    notifications: rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      filename: r.filename,
      status: r.status as DocumentStatus,
      createdAt: r.created_at.toISOString(),
      read: r.read_at !== null,
    })),
    unread: count,
  };
}

export async function markNotificationsRead(userId: string): Promise<void> {
  await ready();
  const sql = getSql();
  await sql`UPDATE document_notifications SET read_at = NOW() WHERE user_id = ${userId} AND read_at IS NULL`;
}
