# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

---

## Commands

```bash
npm run dev        # start dev server at localhost:3000
npm run build      # production build (runs TypeScript check)
npm run lint       # ESLint
vercel --prod      # deploy to production (Vercel project: prj_jR65uxWe9bE8KIfhJQ7BBEPtBHk8)

# Python agents (Agents/ — see Agents/README.md)
cd Agents && .venv/bin/uvicorn statement_reader.server:app --port 8010   # statement reader API
cd Agents && .venv/bin/pytest                                             # agent tests
cd Agents && docker compose --env-file ../.env.local up --build -d       # agent in Docker
cd Agents && ./deploy-vercel.sh                                           # agent → Vercel (Container runtime)
```

The Next.js app has no test suite. Verify app changes by running `npm run build` (TypeScript errors surface here) and manually testing on `localhost:3000`. The agents in `Agents/` do have one (`pytest`).

---

## Architecture

### Next.js 16 — key differences from older versions

- **Middleware is `src/proxy.ts`, not `middleware.ts`**. The file exports a named `proxy` function, not a default export. Next.js 16 changed the middleware convention; see `node_modules/next/dist/docs/` before writing any middleware code.
- **Tailwind CSS 4** — no `tailwind.config.js`; configured via CSS `@theme` block in `globals.css`. Utility classes behave differently in some edge cases vs v3.
- **React 19** — concurrent features are default; avoid patterns that assume legacy render behaviour.

### Authentication (NextAuth v5 beta)

- Config: `src/lib/auth.ts` — credentials-only provider, JWT strategy, `pages.signIn = "/login"`
- Server-side session: `await auth()` (imported from `@/lib/auth`)
- Client-side session: `useSession()` from `next-auth/react`
- **Login error handling**: `signIn("credentials", { callbackUrl: "/" })` with no `redirect: false`. On failure NextAuth redirects to `/login?error=CredentialsSignin`; the page reads that URL param via `useSearchParams` and shows the error. Do **not** use `redirect: false` — in v5 it silently hangs on credential failure.
- **Post-signup**: signup API route creates the user, then client calls `signIn("credentials", { redirect: false })` — this works because credentials are valid at that point.
- Auth pages allowed without a session: `/login`, `/signup`, `/forgot-password`, `/reset-password` — configured in `src/proxy.ts`.

### Database (`src/lib/db.ts` + `src/lib/store.ts`)

- Driver: `postgres` (npm package) connecting to **Supabase PostgreSQL** via `DATABASE_URL`.
- **Schema is auto-bootstrapped**: `ensureSchema()` is called lazily on first DB use. To add a table or column, add it to `ensureSchema()` — use `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` so it's idempotent on existing deployments.
- **All queries in `store.ts`** — this is the single DB access layer. Pages call `store.ts` functions; API routes call `store.ts` functions.
- **Multi-user scoping**: every query filters by `user_id`. Admin user (`is_admin = true`) sees all data. The seeded admin credentials are `admin` / `thewickedengineer`.
- **Duplicate transactions**: a row can only duplicate one *already saved* from an earlier statement, never another row of its own. `findAlreadyAdded()` matches on `(date, description, amount, type, account_name, user_id)` and counts, so one saved match accounts for one row. The review screen marks matches and leaves them out unless the user includes them; saving itself never skips a row.
- **Account details editing** (`PATCH /api/accounts/[id]`, `updateAccountDetails`) accepts only
  `name`, `type`, `institution`, `cardName`; everything else comes from statements. An account keeps
  its id when renamed, and transactions / uploads / statement documents refer to it by name and type,
  so a rename or retype is carried onto them in the same transaction. Never derive an account id
  from its name — use `resolveAccountId()`. Investment ↔ banking type changes are refused.
- **Added for the UI rework**: `accounts` gained `institution, mask, credit_limit, statement_close_date, payment_due_date, minimum_payment, interest_rate`; `transactions` gained `confidence, needs_review`; new tables `balance_snapshots` (net-worth history behind the Overview sparkline, written on every confirm) and `category_goals` (monthly caps behind Goals).

### Statement Queue

Every upload is a batch. Each file (and each statement inside a ZIP) becomes a row in
`statement_documents`, file bytes included, and is read in the background **one at a time per
user**:

`pending → processing → processed → reviewed`, with `failed` (and a retry) for a file that can't
be read. Nothing reaches `transactions`, `holdings` or `accounts` until the user reviews it.

| Piece | Where |
|---|---|
| Store a file, list the queue + notifications | `POST` / `GET /api/documents` |
| Remove, retry, review | `/api/documents/[id]`, `…/retry`, `…/review` |
| Restart the queue | `POST /api/documents/process` |
| The worker | `src/lib/document-queue.ts` (`runQueue`, started with `after()`) |
| Reading a file, ZIP unpacking, validation | `src/lib/statement-parse.ts` |
| Saving a reviewed statement | `src/lib/statement-save.ts` |
| Client poll (bell + list) | `src/components/documents-provider.tsx` |

- **One at a time is a database rule**: `idx_documents_one_processing` is a partial unique index,
  so a second worker's claim fails instead of racing.
- **Status changes and their `document_notifications` row are written in one SQL statement.** Add
  any new transition the same way.
- **A worker owns its document through `claim_token`** and heartbeats every 20 s. Two minutes of
  silence (a restart) puts it back to pending; the third time, it fails. Results from a worker
  that lost its document, or whose document was removed, are discarded.
- **Queue queries are scoped to the owner even for admins**, unlike the rest of `store.ts`.
- **The review route takes only decisions**: which rows, category, corrected amount and direction,
  payment due and its date. The rest comes from the stored result. A match the user hasn't seen
  (another statement saved meanwhile) returns 409 for them to decide.
- **`commitReview` is all or nothing** and locks the document, which is what makes a repeated save
  harmless. Account writes run before it because they can be repeated.
- `statementTotals()` in `aggregates.ts` is the statement summary (initial balance, money out, money
  in, payment due) on the review screen and the balance that gets saved.
- Files upload **one per request**. Next truncates request bodies over
  `experimental.proxyClientMaxBodySize` silently, so keep that above the 20 MB file limit.
- On Vercel a run reads a single document and the browser's poll starts the next, so the queue
  only advances while the app is open. A long-running server works through it unattended.

Reading a file takes one of two paths:

**PDF** → `parsePDFWithMistral()` in `src/lib/pdf-mistral-parser.ts`.

**When `STATEMENT_AGENT_URL` is set, every PDF goes to the statement reader agent instead**
(`Agents/statement_reader/`, Python, called via `src/lib/statement-agent.ts`). The agent OCRs
with Tesseract, filters the text to the relevant lines (`prefilter.py`), and extracts with Mistral
or an Azure Foundry deployment in **at most two model calls**: one extraction, plus one revision
only if its checks fail (balances must reconcile, card dates must make sense). Its raw extraction then goes through
`normalizeStatement()`, the same normaliser as the in-process path, so the storage rules live in
one place. `Agents/statement_reader/spec.py` mirrors the prompt rules below. **Change both
together.** No fallback: if the agent is configured and fails, the upload fails with its message.

Otherwise the in-process path runs, two stages:

1. **OCR / layout → markdown** (`extractMarkdownFromPDF`). **Mistral OCR (`mistral-ocr-latest`)
   is the default provider.** Azure AI Document Intelligence is opt-in via
   `PDF_OCR_PROVIDER=azure` and falls back to Mistral OCR when unconfigured, empty or erroring,
   so an Azure outage degrades rather than breaks uploads. Azure's `prebuilt-layout` rebuilds
   multi-column transaction tables as HTML tables, which preserves the withdrawals/deposits
   distinction that flowed OCR loses — switch the default over once a custom model is trained
   (`AZURE_DOC_INTELLIGENCE_MODEL` + `PDF_OCR_PROVIDER=azure`).
2. **Markdown → structured JSON** (`mistral-small-latest`): the transaction rows plus the
   statement header (see below). Requires `MISTRAL_API_KEY` regardless of the OCR provider.

**Statement header → `accounts`.** `parsePDFWithMistral` returns a `StatementSummary` alongside
the rows: `bankName`, `accountNumber`, `statementStartDate`/`statementEndDate`,
`previousBalance`, `closingBalance`, and — credit cards only — `cardName` (product name, e.g.
"Passport Visa Infinite"), `creditLimit`, `minimumPayment`,
`paymentDueDate`, `statementCloseDate`, `interestRate`. They are stored on the
document as `StatementFacts`, shown on the review screen, and `saveReviewedStatement` maps them
onto `accounts.institution / card_name / mask / credit_limit / minimum_payment / payment_due_date /
statement_close_date / interest_rate`. That is what populates the utilisation bar, the 30%
marker, the due-date strip and the "This cycle" panel.

Two safeguards worth knowing:

- **Every header field has a label-scan fallback** over the raw OCR markdown
  (`findAmountNearLabel` / `findDateNearLabel` / `findRateNearLabel`), used only when the
  structuring model returned nothing (except `bankName` and `cardName`, which have no label to anchor on). The scans are label-anchored and exclude near-miss labels —
  "available credit" is not the credit limit, the cash-advance rate is not the purchase APR.
  `statementEndDate` deliberately has **no** fallback: a "statement period" line carries two
  dates and a scan would as happily return the period's start.
- **The cycle fields are only read for `credit_card` accounts.** A stray "credit limit" on a
  chequing statement would otherwise draw a utilisation bar on an account with no limit.
  `upsertAccount` COALESCEs all of this metadata, so a statement that is silent about a field —
  or a CSV, which carries none of it — never blanks a hand-entered value.

The Azure client is `src/lib/azure-doc-intelligence.ts` (REST, no SDK — same convention as Resend):
`analyzeDocument`, `extractMarkdown`, `extractFields`, `listModels`. It submits to
`{endpoint}/documentintelligence/documentModels/{modelId}:analyze?api-version=2024-11-30`, then
polls `Operation-Location` with backoff until `succeeded`.

Only `prebuilt-layout` and `prebuilt-read` accept `outputContentFormat=markdown`; field-extracting
models (`prebuilt-bankStatement.us`, custom models) return `documents[].fields` instead, which is
what `extractFields` reads. Point `AZURE_DOC_INTELLIGENCE_MODEL` at a custom model id to use one.

**Excel / CSV** → `parseExcelTransactions()` in `src/lib/parser.ts` (keyword-based), then `categorizeTransactionsWithMistral()` in `src/lib/categorizer.ts`
- Mistral categorises in batches of 50 via `mistral-small-latest`
- Falls back to keyword matching silently if `MISTRAL_API_KEY` is absent or the API call fails

**Confidence**: both paths return a 0–1 `confidence` per row. Keyword fallback scores 0.5. The
`/import/[id]` review queue shows the score, requires explicit confirmation below 0.8 before saving,
and marks anything saved unconfirmed as `needs_review` — which surfaces as a flag chip on
Transactions and an item in the Overview attention queue.

**ZIP**: unpacked with `adm-zip` at upload; each supported file becomes its own document.

### Routes & screens (UI rework)

| Route | Screen | Notes |
|---|---|---|
| `/` | Overview | Net-worth hero + sparkline, attention queue, accounts strip, 12-month trend, goals, recurring |
| `/accounts` | Accounts | KPIs, grouped account cards (cash / credit / investments) |
| `/accounts/[id]` | Account detail | 3-panel header, cycle strip, category rollup, recurring, transactions |
| `/month` | Month view | KPI strip, diverging daily flow, spend by account, categories vs 3-mo avg, income sources |
| `/transactions` | Transactions | Day-grouped table, filter chips, recurring / needs-review flag chips |
| `/goals` | Goals | Category caps with inline editing, projection marker, rule-based suggestions |
| `/import` | Import statements | Batch upload + the statement list with each document's status |
| `/import/[id]` | Review a statement | Review queue → save → reviewed; also shows pending, processing, failed and reviewed documents |
| `/portfolio`, `/portfolio/[symbol]`, `/research`, `/chanakya` | Not built yet | Hidden from the nav via `enabled: false` in `src/lib/nav.ts` |

`/spending` and `/insights` redirect to `/transactions` and `/month` (see `next.config.ts`).

Period-scoped screens (`/month`, `/transactions`, `/goals`) read the month from `?month=YYYY-MM`
via `useMonthParam()` so views are shareable. `PERIOD_SCOPED` in `src/lib/nav.ts` decides which
headers show the month picker.

Screens are **server components** that call `store.ts` directly and hand data to a client
`*-screen.tsx` component. API routes exist for mutations and client-side refetch, not initial render.

### Aggregates — derived, never stored

**All** cross-row maths lives in `src/lib/aggregates.ts`: net worth, cash, card debt, invested,
month summaries, daily flow, category rollups and 3-month deltas, spend by account, income sources,
utilisation, credit-card cycles, goal status/projection, and the Overview attention queue.

Nothing derived is written to the database. A total that disagrees with the list beneath it is a
bug — compute from the rows, and add new maths to this module rather than inline in a screen.

### App shell

`layout.tsx` → `Providers` (session → theme → Chanakya → page title) → `AppShell`:

- `Sidebar` — 238px sticky, three nav groups from `src/lib/nav.ts`; items with `enabled: false`
  are hidden so the nav never links to a 404.
- `PageHeader` — sticky 58px, title from `PAGE_TITLES` (a detail page overrides it with
  `usePageTitle().setTitle`), optional month picker, "Ask Chanakya", and the notification bell
  (every document status change; opening it marks them read).
- `ChanakyaDock` — 376px sticky right column. Chrome is final; the body says the assistant isn't
  connected rather than faking answers. `useChanakya().openDock({ seed })` opens it from any screen.

- `MobileTabs` — four-tab bottom bar (Home / Accounts / Activity / Chanakya) below `lg`; the
  Chanakya tab toggles the dock, which becomes a full-screen sheet at that width. The sidebar
  drawer still reaches everything else. Hit targets are ≥44px.

Main is `min-w-0` and every multi-column row uses `AutoGrid` (`auto-fit / minmax`) so content
reflows when the dock takes 376px — fixed `fr` tracks collapse below their content there.

Header titles come from `titleForPath()` in `src/lib/nav.ts`, which falls back to the parent
section for detail routes, so the header is never briefly wrong before a page sets its override.

### Design tokens & UI primitives

`globals.css` defines the palette on `:root` / `[data-theme="light"]`:
`--bg --panel --panel2 --line --line2 --ink --ink2 --ink3 --em --em2 --emdim --warn --bad --on-em
--nav-active --sheen`, exposed to Tailwind through `@theme inline` (`bg-panel`, `text-ink2`, …).
The pre-rework aliases (`--background`, `--card`, `--muted`, `--border` …) have been removed —
use the tokens above.

`--on-em` (#04140E) is the text colour on an `--em` filled button; never white.
`--nav-active` is the active nav text: `--em2` in dark, `--em` in light, because `--em2` is too
light to read on the near-white sidebar.

**No shadows anywhere** — elevation is `--panel` / `--panel2` plus `1px solid var(--line)`.
Emphasis is a coloured border or an `--emdim` fill.

**Theme**: the server reads the `finity-theme` cookie in `layout.tsx` and renders
`<html data-theme>`, passing the same value into `ThemeProvider`. Server and client therefore
always agree — no pre-paint script, no flash, no hydration mismatch. The toggle writes the cookie.

`THEME_COOKIE` lives in `src/lib/theme.ts`, **not** in the `"use client"` provider: every export
of a client module becomes a client reference on the server, so importing the constant from there
handed `cookies().get()` a proxy instead of the string and the theme silently never applied.

Primitives in `src/components/ui/`: `card.tsx` (Card / CardHeader / Eyebrow / AutoGrid),
`figures.tsx` (Figure / Mono / DeltaPill / Pill), `bits.tsx` (ProgressBar / StackedBar / Swatch /
Skeleton / Segmented / Button / EmptyState), `icon-chip.tsx` (IconChip / CategoryChip / CategoryTag),
`charts.tsx` (DivergingFlow / PairedBars / Sparkline — plain SVG, not recharts),
`dropdown-chip.tsx`.

**Numbers are the product.** Every figure uses Geist Mono with `tabular-nums` (the `.mf-num`
class or a `Figure` / `Mono` component) and a true minus (U+2212) via `formatMoney()` in
`src/lib/utils.ts`. Never format money with raw `Intl` or a hyphen.

### Auth pages

`/login`, `/signup`, `/forgot-password`, `/reset-password` share `src/components/auth/`:
`auth-layout.tsx` (split marketing/form shell, `AuthHeading`, `AuthFooterLink`) and
`auth-field.tsx` (`Field`, `PasswordField`, `SubmitButton`, `Banner`). They use the same tokens as
the app and follow the theme — the mockup doesn't cover auth, so they deliberately reuse the app's
visual rules rather than inventing a second language.

Each auth route has its own `loading.tsx` so it does not inherit the dashboard skeleton from
`app/loading.tsx`.

### Password reset

`POST /api/auth/forgot-password` → generates `crypto.randomBytes(32)` token, stores in `password_reset_tokens` table (1 hr TTL), sends email via **Resend API** (`fetch` — no SDK). Falls back to `console.log` if `RESEND_API_KEY` is not set.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Supabase PostgreSQL pooler URL |
| `AUTH_SECRET` | Yes | NextAuth JWT signing secret (`openssl rand -base64 32`) |
| `AUTH_URL` | Yes | Full deployment base URL |
| `AUTH_TRUST_HOST` | Yes | Set `true` on Vercel |
| `MISTRAL_API_KEY` | Yes for PDF | Structures parsed statements + categorisation; Excel/CSV degrades to keyword fallback without it |
| `PDF_OCR_PROVIDER` | No | `mistral` (default) or `azure` — which provider runs the PDF OCR stage |
| `AZURE_DOC_INTELLIGENCE_ENDPOINT` | No | Document Intelligence resource URL; only used when `PDF_OCR_PROVIDER=azure` |
| `AZURE_DOC_INTELLIGENCE_KEY` | No | Key for the above |
| `AZURE_DOC_INTELLIGENCE_MODEL` | No | Defaults to `prebuilt-layout`; set to a custom model id once trained |
| `RESEND_API_KEY` | No | Transactional email for password reset; logs to console if absent |
| `STATEMENT_AGENT_URL` | No | Statement reader agent base URL (e.g. `http://127.0.0.1:8010`). Set = all PDFs go through the agent |
| `STATEMENT_AGENT_TOKEN` | No | Shared bearer secret between app and agent; both read it from `.env.local` |
| `STATEMENT_AGENT_TIMEOUT_MS` | No | Defaults to 300000 |

The agent's own variables (`STATEMENT_MODEL_PROVIDER`, `AZURE_FOUNDRY_*`, `STATEMENT_OCR_MODE`,
Tesseract settings) are documented in `Agents/README.md`.
