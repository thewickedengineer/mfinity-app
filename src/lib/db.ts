import postgres from "postgres";
import bcrypt from "bcryptjs";

// Singleton — created lazily on first query, not at module-load time
const globalForDb = globalThis as unknown as { _sql: ReturnType<typeof postgres> | undefined };

export function getSql() {
  if (globalForDb._sql) return globalForDb._sql;

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set in .env.local");

  const instance = postgres(url, {
    ssl: { rejectUnauthorized: false },
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  if (process.env.NODE_ENV !== "production") {
    globalForDb._sql = instance;
  }

  return instance;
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
  await sql`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;
  await sql`ALTER TABLE accounts     ADD COLUMN IF NOT EXISTS balance_date TEXT`;
  await sql`ALTER TABLE holdings     ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;
  await sql`ALTER TABLE uploads      ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id)`;

  await sql`CREATE INDEX IF NOT EXISTS idx_transactions_date   ON transactions (date)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_transactions_upload ON transactions (upload_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_transactions_user   ON transactions (user_id)`;

  // Seed admin user
  const adminHash = await bcrypt.hash("thewickedengineer", 10);
  await sql`
    INSERT INTO users (id, email, name, password_hash, is_admin)
    VALUES ('admin', 'admin', 'Admin', ${adminHash}, true)
    ON CONFLICT (id) DO NOTHING
  `;
}
