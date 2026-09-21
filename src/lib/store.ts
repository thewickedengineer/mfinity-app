import { getSql, ensureSchema } from "./db";
import type { Transaction, Account, InvestmentHolding, Upload, TransactionCategory } from "./types";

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

export interface AddTransactionsResult {
  inserted: number;
  skipped: number;
}

export async function addTransactions(
  transactions: Transaction[],
  userId: string
): Promise<AddTransactionsResult> {
  if (transactions.length === 0) return { inserted: 0, skipped: 0 };
  await ready();
  const sql = getSql();

  let inserted = 0;
  let skipped = 0;

  for (const t of transactions) {
    // Skip if an identical transaction already exists for this user
    // (same date, description, amount, type and account — natural dedup key)
    const rows = await sql<{ id: string }[]>`
      INSERT INTO transactions
        (id, date, description, amount, type, category, account_type, account_name, upload_id, notes, user_id, is_recurring)
      SELECT
        ${t.id}, ${t.date}::date, ${t.description}, ${t.amount}, ${t.type},
        ${t.category}, ${t.accountType}, ${t.accountName}, ${t.uploadId},
        ${t.notes ?? null}, ${userId}, ${t.isRecurring ?? false}
      WHERE NOT EXISTS (
        SELECT 1 FROM transactions
        WHERE user_id     = ${userId}
          AND date        = ${t.date}::date
          AND description = ${t.description}
          AND amount      = ${t.amount}
          AND type        = ${t.type}
          AND account_name = ${t.accountName}
      )
      RETURNING id
    `;
    if (rows.length > 0) inserted++;
    else skipped++;
  }

  return { inserted, skipped };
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
};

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
  const r = rows[0];
  const type = r.type as Account["type"];
  const rawBalance = parseFloat(r.balance);
  const balance = type === "credit_card" ? -Math.abs(rawBalance) : rawBalance;
  return { id: r.id, name: r.name, type, balance, currency: r.currency, balanceDate: r.balance_date ?? undefined };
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

  return rows.map((r) => {
    const type = r.type as Account["type"];
    const rawBalance = parseFloat(r.balance);
    // Credit card balances are liabilities — always display as non-positive
    const balance = type === "credit_card" ? -Math.abs(rawBalance) : rawBalance;
    return { id: r.id, name: r.name, type, balance, currency: r.currency, balanceDate: r.balance_date ?? undefined };
  });
}

export async function upsertAccount(account: Account, userId: string): Promise<void> {
  await ready();
  const sql = getSql();
  const bd = account.balanceDate ?? null;
  await sql`
    INSERT INTO accounts (id, name, type, balance, currency, user_id, balance_date)
    VALUES (${account.id}, ${account.name}, ${account.type}, ${account.balance}, ${account.currency}, ${userId}, ${bd})
    ON CONFLICT (id) DO UPDATE
      SET name     = EXCLUDED.name,
          type     = EXCLUDED.type,
          currency = EXCLUDED.currency,
          -- For chequing/savings: only overwrite balance+date when the incoming statement is newer.
          -- Credit card and investment always take the latest value.
          balance = CASE
            WHEN EXCLUDED.type IN ('chequing', 'savings', 'credit_card')
              AND accounts.balance_date IS NOT NULL
              AND EXCLUDED.balance_date IS NOT NULL
              AND EXCLUDED.balance_date < accounts.balance_date
            THEN accounts.balance
            ELSE EXCLUDED.balance
          END,
          balance_date = CASE
            WHEN EXCLUDED.type IN ('chequing', 'savings', 'credit_card')
              AND accounts.balance_date IS NOT NULL
              AND EXCLUDED.balance_date IS NOT NULL
              AND EXCLUDED.balance_date < accounts.balance_date
            THEN accounts.balance_date
            ELSE EXCLUDED.balance_date
          END
  `;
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

export async function addUpload(upload: Upload, userId: string): Promise<void> {
  await ready();
  const sql = getSql();
  await sql`
    INSERT INTO uploads (id, filename, upload_date, account_type, account_name, transaction_count, period_start, period_end, user_id)
    VALUES (${upload.id}, ${upload.filename}, ${upload.uploadDate}, ${upload.accountType}, ${upload.accountName}, ${upload.transactionCount}, ${upload.periodStart}, ${upload.periodEnd}, ${userId})
    ON CONFLICT (id) DO NOTHING
  `;
}

type UploadRow = {
  id: string; filename: string; upload_date: Date; account_type: string;
  account_name: string; transaction_count: number; period_start: string; period_end: string;
};
