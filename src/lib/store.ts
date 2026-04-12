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
        (id, date, description, amount, type, category, account_type, account_name, upload_id, notes, user_id)
      SELECT
        ${t.id}, ${t.date}::date, ${t.description}, ${t.amount}, ${t.type},
        ${t.category}, ${t.accountType}, ${t.accountName}, ${t.uploadId},
        ${t.notes ?? null}, ${userId}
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
  patch: { category?: TransactionCategory; notes?: string },
  userId: string,
  isAdmin: boolean
): Promise<void> {
  await ready();
  const sql = getSql();
  if (patch.category !== undefined && patch.notes !== undefined) {
    if (isAdmin) {
      await sql`UPDATE transactions SET category = ${patch.category}, notes = ${patch.notes} WHERE id = ${id}`;
    } else {
      await sql`UPDATE transactions SET category = ${patch.category}, notes = ${patch.notes} WHERE id = ${id} AND user_id = ${userId}`;
    }
  } else if (patch.category !== undefined) {
    if (isAdmin) {
      await sql`UPDATE transactions SET category = ${patch.category} WHERE id = ${id}`;
    } else {
      await sql`UPDATE transactions SET category = ${patch.category} WHERE id = ${id} AND user_id = ${userId}`;
    }
  } else if (patch.notes !== undefined) {
    if (isAdmin) {
      await sql`UPDATE transactions SET notes = ${patch.notes} WHERE id = ${id}`;
    } else {
      await sql`UPDATE transactions SET notes = ${patch.notes} WHERE id = ${id} AND user_id = ${userId}`;
    }
  }
}

type TxRow = {
  id: string; date: Date; description: string; amount: string;
  type: string; category: string; account_type: string; account_name: string;
  upload_id: string; notes: string | null;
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
  return rows.length;
}

// ── Accounts ────────────────────────────────────────────────────────────────

export async function getAccounts(userId: string, isAdmin: boolean): Promise<Account[]> {
  await ready();
  const sql = getSql();
  const rows = isAdmin
    ? await sql<{ id: string; name: string; type: string; balance: string; currency: string }[]>`
        SELECT * FROM accounts ORDER BY name`
    : await sql<{ id: string; name: string; type: string; balance: string; currency: string }[]>`
        SELECT * FROM accounts WHERE user_id = ${userId} ORDER BY name`;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type as Account["type"],
    balance: parseFloat(r.balance),
    currency: r.currency,
  }));
}

export async function upsertAccount(account: Account, userId: string): Promise<void> {
  await ready();
  const sql = getSql();
  await sql`
    INSERT INTO accounts (id, name, type, balance, currency, user_id)
    VALUES (${account.id}, ${account.name}, ${account.type}, ${account.balance}, ${account.currency}, ${userId})
    ON CONFLICT (id) DO UPDATE
      SET name     = EXCLUDED.name,
          type     = EXCLUDED.type,
          balance  = EXCLUDED.balance,
          currency = EXCLUDED.currency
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
