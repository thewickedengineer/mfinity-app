# mFinity UI Makeover — Adoption & Phased Implementation Plan

Source of truth for the design: `UI Mockup/AI-Powered Finance Management.zip` →
`design_handoff_mfinity_ai/` (README.md + `mFinity AI.dc.html`). Serve that folder with
`npx serve .` and click through the sidebar; every value below is lifted from its README.

This document is the engineering plan for turning the current 3-screen transaction viewer
into the 11-screen "AI finance OS" the mockup describes, without breaking the app at any
point along the way.

---

## 1. Where we are vs. where the mockup goes

### What exists and survives

| Area | Today | Mockup expectation | Verdict |
|---|---|---|---|
| Auth (`src/lib/auth.ts`, `src/proxy.ts`) | NextAuth v5, credentials, JWT | Unchanged | Keep as-is |
| DB layer (`db.ts`, `store.ts`) | `postgres` + `ensureSchema()`; all queries in `store.ts` | Same layer, more tables | Extend |
| Ingest (`/api/upload/parse` → `/api/upload/confirm`) | PDF via Mistral OCR, CSV/XLSX keyword parse, Mistral categorisation, recurring detection, review, save | Same pipeline, new **confidence** + **duplicate prediction** + **account detection**, rendered as a page not a modal | Extend |
| Recurring (`getRecurringSummary`, `is_recurring`) | Just landed (commit 46ff3a7) | Overview "Recurring · next 30 days", Transactions flag chip, Account-detail "Recurring on this card" | Reuse directly |
| Accounts + balances | `accounts` table with `balance`, `balance_date`; recalculation from tx history | Adds mask, limit, statement/due dates, min payment, utilisation | Extend schema |
| Holdings | Flat `holdings` table, written on investment-statement upload, read only by dashboard total | Portfolio / Holding detail / Research with lots, asset class, on-demand quotes + research | Rebuild on top |
| Theme (`theme-provider.tsx`, `globals.css`) | dark/light via `data-theme`, CSS vars `--background`, `--card`, `--muted`, `--border`… | Same mechanism, **new darker palette** with `--bg / --panel / --panel2 / --line / --ink…` names | Re-token |
| Sidebar | Flat 3-item nav, mobile drawer | 238px sidebar, 3 groups (MONEY / INVEST / INTELLIGENCE), 2px active bar | Rewrite component |
| Category config (`CATEGORY_CONFIG`, `category-icon.tsx`) | 19 categories + colours | Identical | Keep, single source of truth |
| Fonts | Geist + Geist Mono via `next/font` | Same | Keep |

### What is genuinely new

| Capability | Screens that need it | Needs |
|---|---|---|
| Page shell: sticky 58px header (title · month picker · Ask Chanakya), 3-column layout with a 376px dock | All | New layout + a page-header context |
| Credit-card cycle model (limit, statement close, due date, minimum, interest) | Overview "needs attention", Accounts, Account detail | New columns + a source for the values (statement parse and/or manual edit) |
| Net-worth history (30D sparkline, `+4.1% · 30D`) | Overview | `balance_snapshots` table written on every confirm |
| Category goals / caps, projection, streak, suggested adjustments | Overview, Goals | `category_goals` table + pace maths |
| Categorisation confidence + "needs review" flag | Import review queue, Transactions flag chip, Overview "3 transactions need review" | Categoriser returns a score; `transactions.needs_review` |
| Chanakya (AI assistant): streaming chat, tools over the user's data, threads, embedded charts, dock + full page, per-screen "AI noticed" cards | Overview, Month view, Goals, Chanakya, dock everywhere | LLM provider, `/api/chanakya`, `chat_threads` + `chat_messages` tables |
| Natural-language transaction search ("costco over $100") | Transactions | Small LLM call → structured filter |
| Portfolio model: asset class, contract multiplier, lots, account link | Portfolio, Holding detail | Schema + import changes |
| On-demand market data: quotes, fundamentals, news, insider activity, analyst consensus, 24h cache, never polled | Portfolio, Holding detail, Research | Market-data provider adapter + `research_cache` table |
| Watchlist | Research | `watchlist` table |
| Mobile: bottom tab bar + three flows | Mobile frames | Responsive rework of Overview, Account detail, Chanakya |

---

## 2. Target architecture

### Routes (App Router)

```
/                     Overview           (was Dashboard)
/accounts             Accounts
/accounts/[id]        Account detail
/month                Month view         (absorbs /insights)
/transactions         Transactions       (was /spending — keep a redirect)
/goals                Goals
/import               Import statements  (replaces the upload modal)
/chanakya             Chanakya full page
/portfolio            Portfolio
/portfolio/[symbol]   Holding detail     (not a nav item)
/research             Research
/login /signup /forgot-password /reset-password   (restyled, unchanged behaviour)
```

Period-scoped screens (`/month`, `/transactions`, `/goals`) read the month from
`?month=YYYY-MM` so views are shareable; a `useMonthParam()` hook owns that.

### Layout

```
<html data-theme>
  <body>
    <Sidebar 238px sticky />            groups: MONEY / INVEST / INTELLIGENCE
    <main>
      <PageHeader />                    title + (month picker?) + Ask Chanakya
      {children}                        padding 24px, every row auto-fit minmax(300px,1fr)
    </main>
    <ChanakyaDock 376px sticky />       mounted once, toggled globally, seeded by any screen
```

Pages declare their header via a small client context (`usePageHeader({ title, monthPicker: true })`).
The dock's open state, seed question and active thread live in a `ChanakyaProvider` next to
`ThemeProvider` in `components/providers.tsx`.

### Data-flow rules (from the README, enforced in code)

1. **Derived, never stored.** Net worth, cash, card debt, invested, monthly income/spend/net,
   category rollups, utilisation, allocation, group subtotals, P/L are all computed from rows.
   Put the maths in `src/lib/aggregates.ts` as pure functions so every screen shares one
   implementation and the numbers reconcile.
2. **Server data via `store.ts`**, one function per screen-level query, all `user_id`-scoped.
3. **On-demand is a promise.** Nothing on the market-data surfaces fetches on load, prefetches,
   or polls. Fetch happens only on an explicit click, and the cost/time hint is shown before it.
4. **Numbers are the product.** Geist Mono + `tabular-nums` for every figure, right-aligned in
   tables, true minus (U+2212). A `formatMoney()` helper in `utils.ts` enforces this everywhere.

### Design tokens

`globals.css` gains the mockup's palette and keeps the old variable names as aliases during
the transition so untouched pages keep rendering:

```css
:root, [data-theme="dark"] {
  --bg:#070C16; --panel:#0C1425; --panel2:#111C31;
  --line:rgba(255,255,255,.07); --line2:rgba(255,255,255,.14);
  --ink:#E8EEF5; --ink2:#93A7C0; --ink3:#5F7189;
  --em:#10B981; --em2:#34D399; --emdim:rgba(16,185,129,.13);
  --warn:#F59E0B; --bad:#EF4444;
  --sheen:linear-gradient(135deg,rgba(16,185,129,.18),rgba(16,185,129,0) 60%);
  /* transitional aliases — remove in Phase 6 */
  --background:var(--bg); --card:var(--panel); --muted-bg:var(--panel2);
  --foreground:var(--ink); --muted:var(--ink2); --border:var(--line); --primary:var(--em);
}
[data-theme="light"] { /* light values from README §Design Tokens */ }
```

Expose them to Tailwind through the existing `@theme inline` block (`--color-bg`, `--color-panel`,
…) so utilities like `bg-panel border-line text-ink2` work. No shadows anywhere; elevation is
`--panel` / `--panel2` + `1px solid var(--line)`.

### Shared primitives (`src/components/ui/`)

`Card`, `CardHeader` (step marker + title + count badge), `Eyebrow`, `Kpi`, `MonoFigure`
(hero/large/stat variants with the clamp sizes), `IconChip` (category colour @ `22` alpha),
`Pill`, `ProgressBar` (3/5/6/8px, optional vertical marker), `Segmented`, `DropdownChip`,
`DataTable` (grouped rows, sticky subheaders, `overflow-x` wrapper), `Skeleton`, `EmptyState`,
`SheenCard` (the `--em`-bordered AI panel). Build these once in Phase 1; every screen composes them.

---

## 3. Phased plan

Each phase leaves `main` deployable. Work on a long-lived `ui-makeover` branch with a PR per
phase; Vercel preview URLs are the review surface. `npm run build` must pass before every merge.

| Phase | Theme | Status | Depends on |
|---|---|---|---|
| 0 | Decisions & prep | **Open** — model + market-data provider undecided (see below) | — |
| 1 | Design system + app shell | **Done** | 0 |
| 2 | Core money screens (Overview, Accounts, Account detail, Month, Transactions) | **Done** | 1 |
| 3 | Import rework + Goals | **Done** (rule-based suggestions; AI versions in Phase 4) | 2 |
| 4 | Chanakya (AI assistant) + AI cards | **Blocked** on the model decision | 2, 3 |
| 5 | Invest: Portfolio, Holding detail, Research | **Blocked** on the market-data provider | 1 (data), 4 |
| 6 | Mobile, states, auth restyle, cleanup | **Done** — mobile tab bar + full-screen dock, route `loading.tsx` skeletons, all four auth pages rebuilt on the token set, legacy CSS aliases and 6 unused deps removed | all |

**Decision update (2026-09-22):** the models will be published on Azure AI Foundry under an M365
Personal plan, with the keys supplied later. That makes the Phase 0 LLM decision an
OpenAI-compatible Foundry endpoint rather than the AI Gateway default — plan for
`AZURE_AI_ENDPOINT` + `AZURE_AI_API_KEY` + a deployment name, behind one adapter in
`src/lib/chanakya/`. The market-data provider for Phase 5 is still open.

Sizes assume one developer working with Claude Code and no test suite; treat them as relative
weights, not commitments.

---

### Phase 0 — Decisions & prep

**Goal:** remove the unknowns that would otherwise stall Phases 4–5 mid-flight.

Decisions to make (recommendation in bold):

1. **LLM for Chanakya.** Mistral already powers OCR/categorisation and should stay there.
   For a tool-using, streaming assistant: **Vercel AI SDK (`ai`) with Claude** — either through
   Vercel AI Gateway (`"anthropic/claude-sonnet-5"`, no extra SDK) or `@ai-sdk/anthropic`
   directly. `@anthropic-ai/sdk` is already in `package.json` but unused; drop it in favour of
   the AI SDK so streaming, tool calls and structured output are one abstraction.
2. **Market-data provider.** Holding detail needs quote, day/52-week range, market cap, P/E,
   dividend, next earnings, news, insider transactions, analyst recommendation + price target.
   **Finnhub** covers all of those endpoints on one key; check TSX coverage (Canadian tickers)
   before committing. Alternatives: Polygon, Alpha Vantage, or split providers behind one adapter.
   Whatever is chosen sits behind `src/lib/market/provider.ts` so it can be swapped.
3. **Source of credit-card cycle data** (limit, statement close, due date, minimum, APR).
   Statement PDFs contain these; **extend `parsePDFWithMistral` to extract them** and also allow
   manual edit on the account card, since CSV imports won't have them.
4. **Sidebar footer line** ("3 banks · 7 accounts"). Derive banks from account names or add an
   `institution` column on `accounts` — recommend the column, populated on import.
5. Confirm the `/spending → /transactions` and `/insights → /month` redirects are acceptable.

Prep tasks:
- Create branch `ui-makeover`; serve the prototype locally and keep it open while building.
- Add a `docs/design-tokens.md` cheat-sheet (or link to the README) for reviewers.
- Read `node_modules/next/dist/docs/` for App Router layouts, `redirects`, `searchParams`, and
  route handlers before Phase 1 — this is Next 16, conventions differ.
- Add env placeholders: `AI_GATEWAY_API_KEY` (or `ANTHROPIC_API_KEY`), `MARKET_DATA_API_KEY`.

**Done when:** decisions 1–5 are written at the top of this file and the branch exists.

---

### Phase 1 — Design system + app shell

**Goal:** the new skin and layout are live; the three existing pages still work inside it.

Build:
- `globals.css`: new palette (both themes) with transitional aliases; `@theme inline` mapping;
  7px custom scrollbar; `mfpulse` + `mfrise` keyframes; remove `shimmer`/`.skeleton` in favour of
  a `Skeleton` component using `--panel2`.
- `src/lib/utils.ts`: `formatMoney(n, { cents?, sign? })` with U+2212 minus and optional
  cents-at-0.5em rendering support; `formatPct`; `monthLabel("2026-09") → "SEP 2026"`.
- `src/components/ui/*` primitives listed in §2.
- `Sidebar` rewrite: 238px, brand lockup with `icon.svg` at 34px, three groups, active state
  (`--emdim` bg, `--em2` text, 2px `--em` left bar), footer with gradient avatar, name,
  institution/account count, theme toggle, sign-out. Nav items for routes that don't exist yet are
  hidden behind a `ROUTES_ENABLED` map so the sidebar never links to a 404.
- `PageHeader` + `PageHeaderProvider`: sticky 58px, title, optional `MonthPicker` (restyled to the
  mono `SEP 2026` chip), "Ask Chanakya" button (opens a placeholder dock in this phase).
- `ChanakyaProvider` + `ChanakyaDock` shell (376px, sticky, close/expand buttons, empty body).
- `layout.tsx`: three-column grid; main content reflows when the dock opens.
- `useMonthParam()` hook: reads/writes `?month=`, defaults to current month.
- Restyle `/login`, `/signup`, `/forgot-password`, `/reset-password` to the new tokens only if
  cheap; otherwise defer to Phase 6.

**Done when:** every existing page renders inside the new shell in both themes, the dock opens
and closes with content reflowing, and `npm run build` passes.

---

### Phase 2 — Core money screens

**Goal:** the five screens that only need data the app already has (plus small schema additions).

Schema (`ensureSchema`, all `IF NOT EXISTS`):
```sql
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS institution TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS mask TEXT;                 -- last 4
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS credit_limit NUMERIC(18,2);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS statement_close_date DATE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS payment_due_date DATE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS minimum_payment NUMERIC(18,2);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS interest_rate NUMERIC(6,3);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS confidence NUMERIC(4,3);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS balance_snapshots (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), account_id TEXT NOT NULL,
  as_of DATE NOT NULL, balance NUMERIC(18,2) NOT NULL, UNIQUE (user_id, account_id, as_of)
);
```
`upsertAccount` writes a `balance_snapshots` row whenever a balance changes; the 30D sparkline
and `+X% · 30D` pill derive from snapshots (fall back to a flat line when <2 points).

Data layer:
- `src/lib/aggregates.ts`: `netWorth(accounts, holdings)`, `monthSummary(tx, month)`
  (income / spend / net / fixed / discretionary, where fixed = recurring debits),
  `categoryRollup(tx)`, `threeMonthAverage(tx, month)`, `dailyFlow(tx, month)`,
  `spendByAccount(tx, month)`, `cycleFor(account, tx)` (statement-close → today window),
  `utilisation(account)`, `upcomingRecurring(groups, days)`.
- `store.ts`: `getAccountDetail(id)`, `getMonthTransactions(month)`, `getBalanceSnapshots(days)`,
  `updateAccountMeta(id, patch)`.
- Routes: `GET /api/overview`, `GET /api/accounts/[id]`, `PATCH /api/accounts/[id]`,
  `GET /api/month?month=`, `GET /api/transactions?month=&account=&category=&q=`.
  Prefer server components that call `store.ts` directly for the initial render and use the
  routes only for client-side refetch (filters, month change).

Screens (in build order — each is a self-contained PR):
1. **Accounts** (`/accounts`): 4 KPIs, three groups with mono totals + hairline rule, account
   cards (utilisation block + due strip for cards), dashed import CTA. Inline "edit details"
   affordance for the new card metadata.
2. **Account detail** (`/accounts/[id]`): three-panel header (balance + 30% marker; payment due;
   this-cycle daily strip), "Where it went", "Recurring on this card", filtered transactions with
   "See all N this cycle". "Pay in full" / "Schedule" are non-functional buttons in this pass —
   there's no payments integration; label them as reminders or hide until there is one.
3. **Month view** (`/month`): 5-up KPI strip, diverging daily-flow chart (SVG, no recharts),
   spend-by-account stacked bar, categories with vs-3-month delta, income sources, and a
   "Monthly read" card that is **static/rule-based** here and becomes Chanakya-generated in Phase 4.
   Redirect `/insights → /month`.
4. **Transactions** (`/transactions`): filter bar (search + four dropdown chips, real filters),
   day-grouped table with sticky `--panel2` day subheaders and per-day net, flag chips (recurring,
   needs-review), mobile card layout. Editing/deleting a row reuses `/api/transactions/[id]`.
   Redirect `/spending → /transactions`. The "AI" search badge is decorative until Phase 4.
5. **Overview** (`/`): net-worth hero with sparkline + footer strip, "Needs your attention"
   (derived: due dates within 14 days, statements closing within 3 days, `needs_review` count),
   accounts strip, income-vs-spend 12-month bars, category goals (reads `category_goals` if
   Phase 3 has landed, otherwise hidden), recurring next 30 days. "Chanakya noticed" is hidden
   until Phase 4.

Retire `year-picker.tsx` and the recharts dependency once no screen imports them.

**Done when:** all five routes render real user data, every total on a screen equals the sum of
the rows beneath it (spot-check with a SQL query), both themes pass, mobile isn't broken.

---

### Phase 3 — Import rework + Goals

**Goal:** the ingest flow becomes a first-class page with confidence and dedupe surfaced; goals
become a real feature.

Import (`/import`):
- Categoriser change (`categorizer.ts`): ask Mistral for `{category, confidence}` per row; the
  keyword fallback returns 0.5. PDF path (`pdf-mistral-parser.ts`) does the same, and also
  extracts account mask, limit, statement close, due date, minimum payment when present.
- `/api/upload/parse` additionally returns `detectedAccount`, `period`, `autoCategorized`,
  `confidenceDistribution`, and `duplicates` — run the same `WHERE NOT EXISTS` predicate as
  `addTransactions` in read-only mode so "Duplicates skipped" is known before saving.
- Page: dropzone (drag-and-drop + "Choose file"), parse summary card, review queue table
  (Accept ≥75% ghost / Confirm <75% solid, reject X, category dropdown, "Accept all suggestions"),
  save button blocked while any sub-80% row is unconfirmed, recent imports from `uploads`.
- `/api/upload/confirm` persists `confidence` and sets `needs_review = true` on rows saved
  below 0.8 without explicit confirmation; writes account metadata; writes a balance snapshot.
- Delete `upload-modal.tsx` once the page covers every path (investment statements included).

Goals (`/goals`):
```sql
CREATE TABLE IF NOT EXISTS category_goals (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), category TEXT NOT NULL,
  monthly_cap NUMERIC(18,2) NOT NULL, note TEXT, created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, category)
);
```
- `aggregates.ts`: `goalStatus(goal, monthTx, today)` → spent, projected (spent ÷ elapsed days ×
  days in month), left, state (on-track / at-risk >85% / over), and `streak(goal, history)`.
- Page: 4 KPIs, caps list with inline pencil editing (`PATCH /api/goals/[id]`) and the 2px
  projection marker, "+ Add a category cap", **Pattern watch** (rule-based: biggest delta vs
  3-month average, most frequent merchant, weekend vs weekday), **Suggested adjustments**
  (rule-based first: raise caps consistently exceeded, lower caps consistently under; Apply writes
  the cap). Phase 4 upgrades both to Chanakya-generated content.
- Overview's "Category goals" card switches on.

**Done when:** a statement can be imported end-to-end from `/import` with the modal deleted, and
a goal can be created, edited, and shows a correct projection mid-month.

---

### Phase 4 — Chanakya

**Goal:** the assistant is real, grounded in the user's rows, and every "AI" surface in the
mockup is backed by it.

Schema:
```sql
CREATE TABLE IF NOT EXISTS chat_threads (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), title TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY, thread_id TEXT REFERENCES chat_threads(id) ON DELETE CASCADE,
  role TEXT NOT NULL, content JSONB NOT NULL, provenance JSONB, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS ai_notes (            -- cached per-screen insights
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), kind TEXT NOT NULL,   -- overview|month|goals
  scope TEXT NOT NULL, content JSONB NOT NULL, generated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, kind, scope)
);
```

Server:
- `src/lib/chanakya/`: system prompt (persona, "answer only from tool results, cite scope"),
  tools that wrap `store.ts` + `aggregates.ts` — `get_accounts`, `get_month_summary`,
  `get_transactions(filter)`, `get_category_rollup`, `get_recurring`, `get_goals`,
  `project_cash(months)`, `get_holdings` (Phase 5). Every tool is `user_id`-scoped from the
  session, never from the model.
- `POST /api/chanakya` — AI SDK `streamText` with tools, persists messages, returns provenance
  (which tools ran, row counts, date range) as a final data part.
- Answer blocks: the model returns markdown plus typed parts for `chart` (bar / delta) and
  `levers`; the client renders them with the same SVG chart primitives as Month view.
- `POST /api/chanakya/notes?kind=overview|month|goals` — generates and caches the
  "Chanakya noticed" / "Monthly read" / "Suggested adjustments" content per scope; regenerated on
  demand or when the underlying month's data changes (compare tx count + sum hash). Never on
  every page load.
- NL search: `POST /api/transactions/parse-query` → `{ merchant?, min?, max?, category?, month? }`
  via a small model; the Transactions page applies it as normal filters.

Client:
- Full page `/chanakya` (860px conversation, rail with starting points + recent threads).
- Dock body (compressed layout, "TRY NEXT" chips, same composer). Any screen can call
  `openDock({ seed: "Why did dining go up in September?" })`.
- Overview "Chanakya noticed", Month view "Monthly read", Goals "Suggested adjustments" +
  "Pattern watch" switch from rule-based to `ai_notes` content, keeping the rule-based version as
  the fallback when no key is configured.

**Done when:** a question about a real month streams an answer whose figures match the Month
view, threads persist across reloads, and the app still works with the AI key unset.

---

### Phase 5 — Invest

**Goal:** Portfolio, Holding detail and Research on top of a proper positions model with strictly
on-demand market data.

Schema:
```sql
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS asset_class TEXT;     -- stock|etf|bond|option|cash
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS multiplier INTEGER NOT NULL DEFAULT 1;
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'CAD';
ALTER TABLE holdings ADD COLUMN IF NOT EXISTS account_name TEXT;
CREATE TABLE IF NOT EXISTS lots (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), holding_id TEXT REFERENCES holdings(id) ON DELETE CASCADE,
  acquired_on DATE NOT NULL, quantity NUMERIC(18,6) NOT NULL, unit_cost NUMERIC(18,4) NOT NULL
);
CREATE TABLE IF NOT EXISTS quotes (
  symbol TEXT PRIMARY KEY, payload JSONB NOT NULL, fetched_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS research_cache (
  user_id TEXT REFERENCES users(id), symbol TEXT NOT NULL, block TEXT NOT NULL,   -- news|insiders|analysts
  payload JSONB NOT NULL, fetched_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (user_id, symbol, block)
);
CREATE TABLE IF NOT EXISTS watchlist (
  user_id TEXT REFERENCES users(id), symbol TEXT NOT NULL, added_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, symbol)
);
```
Drop `market_value` and `gain_loss` from the read path — they are derived from
`quantity × multiplier × last` and lots. Keep the columns until Phase 6 cleanup.

Server:
- `src/lib/market/provider.ts` interface: `quote(symbol)`, `profile(symbol)`, `news(symbol)`,
  `insiders(symbol)`, `analysts(symbol)`; one implementation for the chosen provider.
- `POST /api/market/quotes` (explicit refresh for the holdings table),
  `POST /api/research/[symbol]/[block]` (fetch + cache), `GET` variants that only read cache and
  return `{ state: "fresh" | "stale" | "none", fetchedAt }` for the button states.
- `aggregates.ts`: `positionValue`, `positionPL`, `allocation(holdings)`, `movers(holdings, quotes)`,
  `portfolioWeight`, lot reconciliation (lots must sum to the position; surface a warning if not).
- Investment-statement import writes lots as well as holdings.

Screens:
1. **Portfolio**: KPI header, allocation stacked bar, diverging movers, grouped holdings table
   (segmented control, `overflow-x` + `min-width: 940px`, Research cell with Fresh / Refresh / Run
   states from `research_cache`), lock-icon footer. "Today" and "prices refreshed at" come from the
   `quotes` cache and are blank until the user presses refresh.
2. **Holding detail** (`/portfolio/[symbol]`): quote panel, position panel with `--warn` weight
   above a threshold, lots panel, Deep research panel with per-block state machine
   `idle → fetching → fresh → stale(24h) → error`, cost hint before the click, and a Chanakya
   concentration note (calls the Phase 4 notes endpoint with `kind=holding`).
3. **Research**: symbol search, watchlist with rating pills, selected-symbol header, three
   independent on-demand blocks sharing the same cache + state machine as Holding detail.

**Done when:** the holdings table's group subtotals, allocation and KPI header all reconcile to
the row list (the README's ×100 option case included); no network call to the market provider
happens without a click; stale state flips at 24h.

---

### Phase 6 — Mobile, states, polish, cleanup

**Goal:** finish the responsive target, the undesigned states, and delete the old world.

- **Mobile**: a bottom tab bar (Home / Accounts / Activity / Chanakya) below `lg`; the sidebar
  drawer stays for the rest of the nav. Overview, Account detail and Chanakya get the mockup's
  mobile layouts; hit targets ≥ 44px; the dock becomes a full-screen sheet on mobile.
- **Hover / transition**: `--panel2` row hovers, `--em2` accent-text hovers, border lift on cards,
  120–160ms ease-out.
- **Loading**: `Skeleton` blocks at final dimensions for every card; **empty states** for no
  accounts / no transactions / no holdings / no goals / no threads (these are not in the mockup —
  design them plainly with the dashed-border CTA pattern from Accounts and flag for review).
- **Auth pages** restyled to the token set if not done in Phase 1.
- **Cleanup**: remove transitional CSS aliases, `year-picker.tsx`, `upload-modal.tsx`,
  `/spending` and `/insights` page files (keep the redirects), `recharts`, `@anthropic-ai/sdk`
  if unused, and the `holdings.market_value / gain_loss` columns from the schema (leave the
  columns in the DB; just stop reading them).
- **Accessibility**: contrast check on `--ink3` text over `--panel2` in light mode, focus rings
  on every interactive element, `aria-live` on the Chanakya stream.
- **Docs**: update `CLAUDE.md` (routes, new tables, `aggregates.ts`, Chanakya + market adapters,
  env vars `AI_GATEWAY_API_KEY` / `MARKET_DATA_API_KEY`).

**Done when:** Lighthouse mobile pass on the three flows, no references to the old variable
names or old pages remain, `npm run lint` and `npm run build` are clean.

---

## 4. Risks and how the phasing handles them

| Risk | Mitigation |
|---|---|
| Aggregates drift between screens (the reconciliation bugs the README warns about) | Single `aggregates.ts`; each phase's DoD includes a row-vs-total check |
| Credit-card metadata isn't in every statement | Manual edit on the account card from Phase 2; UI degrades gracefully (no due strip when unknown) |
| LLM cost from per-page AI cards | `ai_notes` cache keyed by scope + data hash; generate on demand, never on load |
| Market-data provider limits / TSX coverage | Adapter interface + 24h cache; provider decision in Phase 0 with a coverage check |
| Big-bang visual change breaking existing pages | Transitional CSS aliases in Phase 1; screens replaced one PR at a time |
| Next 16 conventions differ from training data | Read `node_modules/next/dist/docs/` before each new route type; `proxy.ts` not `middleware.ts` |
| No test suite | Pure functions in `aggregates.ts` are cheap to unit-test — add `vitest` in Phase 2 for that file only |

## 5. Out of scope (explicitly not in the mockup or not buildable yet)

- Real payments ("Pay in full" / "Schedule") — no bank connectivity exists; render as reminders.
- Live/streaming quotes, background refresh, price alerts — contradicts the on-demand rule.
- Multi-currency conversion — everything stays CAD as today.
- Bank connections (Plaid/Flinks) — statements remain the ingest path.


---

## Post-review fixes (2026-09-22 / 23)

Found by walking every screen against real data in both themes.

**Theme was never applied.** `THEME_COOKIE` was exported from a `"use client"` module, so the
server received a client-reference proxy instead of the string and `cookies().get()` always missed.
That also produced a hydration mismatch on the toggle icon, which made React regenerate the tree
and strip `data-theme` entirely. The constant now lives in `src/lib/theme.ts`.

**Data-honesty fixes** — the screens were showing figures that were technically computed but
misleading:

- Account detail summed *all* history and labelled it "This cycle" when no statement close date
  existed. Now falls back to the latest statement month and says so.
- Accounts cards read "No activity this month" for every account because the newest import
  predated today. Now shows real last activity.
- Sub-dollar amounts rendered as "$0" under `cents: false`. `formatMoney` now keeps cents whenever
  rounding would collapse a non-zero figure to zero.
- The "hot day" spend threshold was the mockup's flat $300, tuned to its invented data. Now
  adaptive (2× the period's mean active day) so the highlight means "unusual for you".
- Zero values were painted in accent colours (green income, amber "due in 14 days").
- Category labels rendered raw (`food dining`); now from `CATEGORY_CONFIG`.
- A recurring subtotal shown without cents disagreed with the rows beneath it.

**Chart fixes** — a diverging flow chart with nothing on one side wasted half its canvas and hung
bars off an empty midline; it now collapses to a single direction growing from a baseline. Spend
bars were green (reads as positive) and are now neutral/amber; category bars carry their category
colour. Month axis labels read "07 1" instead of "JUL 1".

**Still open:** Phase 4 (Chanakya) needs the Azure AI Foundry endpoint, deployment name and key.
Phase 5 (Portfolio / Holding detail / Research) needs a market-data provider decision.
