import postgres from "postgres";
import bcrypt from "bcryptjs";

// Module-level singleton — survives across requests within the same serverless instance.
// globalThis is used as a secondary store so the same client survives HMR reloads in dev.
type SqlClient = ReturnType<typeof postgres>;
const g = globalThis as typeof globalThis & { __pgClient?: SqlClient };

let _client: SqlClient | undefined = g.__pgClient;

export function getSql(): SqlClient {
  if (_client) return _client;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  _client = postgres(url, {
    ssl: { rejectUnauthorized: false },
    max: 1,           // one connection per serverless instance — prevents pool growth across Vercel invocations
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,   // required for Supabase PgBouncer transaction-mode pooler
  });

  // Persist on globalThis so dev HMR re-imports reuse the same pool
  g.__pgClient = _client;

  return _client;
}

// ── Schema bootstrap (idempotent) ───────────────────────────────────────────

export async function ensureSchema() {
  const sql = getSql();

  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL UNIQUE,
      name          TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_admin      BOOLEAN NOT NULL DEFAULT false,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS uploads (
      id                TEXT PRIMARY KEY,
      filename          TEXT NOT NULL,
      upload_date       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      account_type      TEXT NOT NULL,
      account_name      TEXT NOT NULL,
      transaction_count INTEGER NOT NULL DEFAULT 0,
      period_start      TEXT,
      period_end        TEXT,
      user_id           TEXT REFERENCES users(id)
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS accounts (
      id       TEXT PRIMARY KEY,
      name     TEXT NOT NULL,
      type     TEXT NOT NULL,
      balance  NUMERIC(18,2) NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'CAD',
      user_id  TEXT REFERENCES users(id)
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS transactions (
      id           TEXT PRIMARY KEY,
      date         DATE NOT NULL,
      description  TEXT NOT NULL,
      amount       NUMERIC(18,2) NOT NULL,
      type         TEXT NOT NULL CHECK (type IN ('credit','debit')),
      category     TEXT NOT NULL,
      account_type TEXT NOT NULL,
      account_name TEXT NOT NULL,
      upload_id    TEXT NOT NULL,
      notes        TEXT,
      user_id      TEXT REFERENCES users(id)
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS holdings (
      id            TEXT PRIMARY KEY,
      symbol        TEXT NOT NULL,
      name          TEXT NOT NULL,
      quantity      NUMERIC(18,6) NOT NULL DEFAULT 0,
      avg_cost      NUMERIC(18,4) NOT NULL DEFAULT 0,
      current_price NUMERIC(18,4) NOT NULL DEFAULT 0,
      market_value  NUMERIC(18,2) NOT NULL DEFAULT 0,
      gain_loss     NUMERIC(18,2) NOT NULL DEFAULT 0,
      account_id    TEXT NOT NULL,
      user_id       TEXT REFERENCES users(id)
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token      TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email      TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      used       BOOLEAN NOT NULL DEFAULT false
    )
  `;

  // Add columns that may be missing on older deployments (must run before indexes)
  await sql`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS notes TEXT`;
  await sql`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS is_recurring BOOLEAN NOT NULL DEFAULT false`;
  await sql`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS balance_date TEXT`;
  await sql`ALTER TABLE holdings     ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;
  await sql`ALTER TABLE uploads      ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;

  // ── UI makeover additions ─────────────────────────────────────────────────
  // Account metadata the Accounts / Account-detail screens need. Populated from
  // statement parsing where available, otherwise editable on the account card.
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS institution TEXT`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS mask TEXT`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS credit_limit NUMERIC(18,2)`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS statement_close_date DATE`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS payment_due NUMERIC(18,2)`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS payment_due_date DATE`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS minimum_payment NUMERIC(18,2)`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS interest_rate NUMERIC(6,3)`;
  // The card's product name as printed on the statement, e.g. "Passport Visa Infinite".
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS card_name TEXT`;

  // Categorisation confidence drives the import review queue and the
  // "needs review" flag chip on Transactions.
  await sql`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS confidence NUMERIC(4,3)`;
  await sql`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false`;

  // Net-worth history behind the Overview sparkline and its 30D delta.
  await sql`
    CREATE TABLE IF NOT EXISTS balance_snapshots (
      id         TEXT PRIMARY KEY,
      user_id    TEXT REFERENCES users(id),
      account_id TEXT NOT NULL,
      as_of      DATE NOT NULL,
      balance    NUMERIC(18,2) NOT NULL,
      UNIQUE (user_id, account_id, as_of)
    )
  `;

  // Monthly spending caps behind the Goals screen.
  await sql`
    CREATE TABLE IF NOT EXISTS category_goals (
      id          TEXT PRIMARY KEY,
      user_id     TEXT REFERENCES users(id),
      category    TEXT NOT NULL,
      monthly_cap NUMERIC(18,2) NOT NULL,
      note        TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, category)
    )
  `;

  // Statement queue: uploaded files wait here to be read and reviewed.
  await sql`
    CREATE TABLE IF NOT EXISTS statement_documents (
      id             TEXT PRIMARY KEY,
      seq            BIGSERIAL,
      user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename       TEXT NOT NULL,
      file_size      INTEGER NOT NULL,
      content        BYTEA NOT NULL,
      account_name   TEXT NOT NULL,
      account_type   TEXT NOT NULL,
      status         TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','processing','processed','reviewed','failed')),
      error          TEXT,
      result         JSONB,
      row_count      INTEGER,
      inserted_count INTEGER,
      skipped_count  INTEGER,
      attempts       INTEGER NOT NULL DEFAULT 0,
      claim_token    TEXT,
      heartbeat_at   TIMESTAMPTZ,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      status_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Every status change, shown under the header bell.
  await sql`
    CREATE TABLE IF NOT EXISTS document_notifications (
      id          TEXT PRIMARY KEY,
      seq         BIGSERIAL,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES statement_documents(id) ON DELETE CASCADE,
      filename    TEXT NOT NULL,
      status      TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      read_at     TIMESTAMPTZ
    )
  `;

  // These hold whole bank statements. The app connects as the table owner and
  // is unaffected; with no policies, Supabase's public REST API can't read them.
  await sql`ALTER TABLE statement_documents    ENABLE ROW LEVEL SECURITY`;
  await sql`ALTER TABLE document_notifications ENABLE ROW LEVEL SECURITY`;

  // One document at a time per user, enforced here rather than by timing.
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_one_processing
      ON statement_documents (user_id) WHERE status = 'processing'
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_documents_user      ON statement_documents (user_id, seq)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_notifications_user  ON document_notifications (user_id, seq)`;

  await sql`CREATE INDEX IF NOT EXISTS idx_transactions_date   ON transactions (date)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_transactions_upload ON transactions (upload_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_transactions_user   ON transactions (user_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_snapshots_user_date ON balance_snapshots (user_id, as_of)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_goals_user          ON category_goals (user_id)`;

  // Seed admin user
  const adminHash = await bcrypt.hash("thewickedengineer", 10);
  await sql`
    INSERT INTO users (id, email, name, password_hash, is_admin)
    VALUES ('admin', 'admin', 'Admin', ${adminHash}, true)
    ON CONFLICT (id) DO NOTHING
  `;
}
