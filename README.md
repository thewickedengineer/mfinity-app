# mFinity — Your Personal Finance Buddy

mFinity is a full-stack personal finance application built with **Next.js 16 App Router**. It lets you upload bank and credit-card statements (PDF, Excel, CSV), automatically categorises every transaction using **Mistral AI**, visualises your spending, and provides monthly insights — all behind a secure, per-user auth layer.

---

## Features

| Area | What it does |
|---|---|
| **Dashboard** | Net worth, monthly income vs spending, spending-by-category donut, recent transactions |
| **Transactions** | Paginated list with search, category filter, month picker, delete a duplicate, clear all transactions for an account/month |
| **Insights** | Monthly savings trend (area chart), top categories, spending mix |
| **Upload** | Drag-and-drop PDF / Excel / CSV / ZIP; supports multiple files at once |
| **AI Categorisation** | Mistral AI classifies every transaction by description and debit/credit type — PDF transactions are classified inline during OCR extraction; Excel/CSV transactions are sent to Mistral in a single batch call after parsing |
| **Auth** | Email + password sign-up / sign-in via NextAuth v5 (bcrypt-hashed passwords, JWT sessions) |
| **Themes** | Dark (default) and light theme, toggled from the sidebar and persisted in `localStorage` |
| **Responsive sidebar** | Dashboard · Transactions · Insights nav; user info and sign-out at the bottom |

---

## Tech Stack

### Frontend
| Library | Version | Purpose |
|---|---|---|
| Next.js | 16.2.1 | App Router, Server Components, API routes |
| React | 19.2.4 | UI rendering |
| Tailwind CSS | 4 | Utility-first styling |
| Recharts | 3 | Charts (bar, area, pie/donut) |
| Lucide React | 1.7 | Icons |
| next/image | — | Optimised logo PNGs (dark/light variants) |
| Geist (next/font) | — | Typography |

### Backend / API
| Library | Version | Purpose |
|---|---|---|
| NextAuth | 5.0.0-beta | JWT session auth, credentials provider |
| postgres | 3 | Supabase PostgreSQL driver |
| bcryptjs | 3 | Password hashing |
| Mistral AI SDK | 2 | OCR (PDF parsing) + transaction categorisation |
| xlsx | 0.18 | Excel / CSV parsing |
| adm-zip | 0.5 | ZIP extraction |
| uuid | 13 | Primary key generation |

### Infrastructure
| Service | Role |
|---|---|
| **Vercel** | Hosting (Next.js 16, Fluid Compute, serverless API routes) |
| **Supabase** | Managed PostgreSQL (AWS `ca-central-1`) |
| **Mistral AI** | `mistral-ocr-latest` for PDF OCR; `mistral-small-latest` for chat / categorisation |

---

## Project Structure

```
src/
├── app/
│   ├── layout.tsx              # Root layout — auth-aware sidebar rendering
│   ├── page.tsx                # Dashboard
│   ├── login/page.tsx          # Split-screen login
│   ├── signup/page.tsx         # Split-screen sign-up
│   ├── spending/page.tsx       # Transactions page
│   ├── insights/page.tsx       # Insights page
│   └── api/
│       ├── auth/               # NextAuth + sign-up endpoints
│       ├── upload/route.ts     # File upload handler (PDF/Excel/CSV/ZIP)
│       ├── transactions/       # GET list, DELETE by id, DELETE by account+month
│       ├── accounts/route.ts   # Account names for upload modal combobox
│       └── dashboard/route.ts  # Dashboard aggregations
├── components/
│   ├── sidebar.tsx             # Navigation + theme toggle
│   ├── upload-modal.tsx        # Drag-drop upload with account combobox
│   ├── finity-logo.tsx         # Theme-aware PNG logo (icon-dark/light.png)
│   ├── theme-provider.tsx      # React context for dark/light switching
│   ├── providers.tsx           # SessionProvider + ThemeProvider wrapper
│   ├── month-picker.tsx        # Month selector used across pages
│   └── category-icon.tsx       # Lucide icon mapped to transaction category
└── lib/
    ├── db.ts                   # PostgreSQL schema bootstrap (ensureSchema)
    ├── store.ts                # All DB queries (transactions, accounts, uploads)
    ├── auth.ts                 # NextAuth config
    ├── parser.ts               # Excel/CSV parser + keyword-based fallback categoriser
    ├── pdf-mistral-parser.ts   # PDF → Mistral OCR → structured JSON with categories
    ├── categorizer.ts          # Batch Mistral categorisation for Excel/CSV
    ├── types.ts                # Shared TypeScript types + CATEGORY_CONFIG
    └── utils.ts                # formatCurrency, cn helpers
```

---

## Database Schema

All tables are created automatically on first boot via `ensureSchema()` in `src/lib/db.ts`.

```sql
-- Users
CREATE TABLE users (
  id       TEXT PRIMARY KEY,
  email    TEXT UNIQUE NOT NULL,
  name     TEXT,
  password TEXT NOT NULL
);

-- Accounts (chequing, savings, credit_card, investment)
CREATE TABLE accounts (
  id       TEXT,
  user_id  TEXT REFERENCES users(id),
  name     TEXT,
  type     TEXT,
  balance  NUMERIC,
  currency TEXT,
  PRIMARY KEY (id, user_id)
);

-- Transactions
CREATE TABLE transactions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT REFERENCES users(id),
  date         DATE,
  description  TEXT,
  amount       NUMERIC,
  type         TEXT,   -- 'credit' | 'debit'
  category     TEXT,
  account_type TEXT,
  account_name TEXT,
  upload_id    TEXT,
  notes        TEXT
);

-- Investment holdings
CREATE TABLE investment_holdings (
  id            TEXT PRIMARY KEY,
  user_id       TEXT,
  symbol        TEXT,
  name          TEXT,
  quantity      NUMERIC,
  avg_cost      NUMERIC,
  current_price NUMERIC,
  market_value  NUMERIC,
  gain_loss     NUMERIC,
  account_id    TEXT
);

-- Upload history
CREATE TABLE uploads (
  id                TEXT PRIMARY KEY,
  user_id           TEXT,
  filename          TEXT,
  upload_date       TIMESTAMPTZ,
  account_type      TEXT,
  account_name      TEXT,
  transaction_count INTEGER,
  period_start      DATE,
  period_end        DATE
);
```

---

## Transaction Categories

Mistral selects one of these 18 categories per transaction:

`salary` · `food_dining` · `shopping` · `health` · `cafe` · `activities` · `education` · `money_transfer` · `bills_utilities` · `transport` · `entertainment` · `groceries` · `rent_mortgage` · `interest` · `dividend` · `investment` · `refund` · `other`

**PDF uploads**: category is determined inline during the Mistral chat extraction step — a single API call produces dates, amounts, types, and categories together.

**Excel / CSV uploads**: transactions are parsed locally first (column detection), then all descriptions + types are sent to `mistral-small-latest` in one batch call (chunks of 50) and categories are applied before saving to the database. Falls back to keyword matching if the API call fails.

---

## AI Integration

### PDF Parsing Pipeline
```
PDF buffer
  → Mistral OCR (mistral-ocr-latest)   — returns markdown per page
  → Mistral Chat (mistral-small-latest) — extracts structured JSON
       { date, description, amount, type, category }
  → Validated and saved to PostgreSQL
```

### Excel / CSV Categorisation Pipeline
```
Excel/CSV buffer
  → xlsx.read()                          — raw rows
  → parseExcelTransactions()             — keyword-based initial categories
  → categorizeTransactionsWithMistral()  — Mistral batch override (50/call)
  → Saved to PostgreSQL
```

---

## Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | Supabase PostgreSQL connection string (pooler URL) |
| `AUTH_SECRET` | Random secret for NextAuth JWT signing (generate with `openssl rand -base64 32`) |
| `AUTH_TRUST_HOST` | Set to `true` on Vercel |
| `AUTH_URL` | Full base URL of the deployment (e.g. `https://your-app.vercel.app`) |
| `MISTRAL_API_KEY` | Mistral AI API key (required for PDF OCR and AI categorisation) |

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Create .env.local with the variables above

# 3. Start the dev server
npm run dev
# → http://localhost:3000
```

The database schema is created automatically on the first API request.

---

## Deployment (Vercel)

The app is deployed on **Vercel** (project `finity`).

```bash
# Install Vercel CLI
npm i -g vercel

# Link to the existing project
vercel link --project prj_jR65uxWe9bE8KIfhJQ7BBEPtBHk8

# Push environment variables
vercel env add DATABASE_URL
vercel env add AUTH_SECRET
vercel env add AUTH_TRUST_HOST
vercel env add AUTH_URL
vercel env add MISTRAL_API_KEY

# Deploy to production
vercel --prod
```

After deployment, set `AUTH_URL` to the assigned `.vercel.app` domain in your Vercel project's environment variables.

---

## Authentication Flow

1. **Sign up**: POST `/api/auth/signup` — hashes password with bcrypt (10 rounds), inserts user, triggers NextAuth sign-in
2. **Sign in**: NextAuth credentials provider verifies bcrypt hash, issues JWT
3. **Session**: `auth()` server function reads JWT from cookie; root layout gates the sidebar on `isAuthed`
4. **Post-login redirect**: `router.refresh()` + `router.replace("/")` ensures the server layout re-renders with the new session so the sidebar appears immediately

---

## Supported File Formats

| Format | Notes |
|---|---|
| PDF | Processed via Mistral OCR — handles scanned and digital statements |
| Excel (`.xlsx`, `.xls`) | Auto-detects date, description, amount/debit/credit columns |
| CSV | Same column detection as Excel |
| ZIP | Extracts all supported files from the archive and processes each |
