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
```

There is no test suite. Verify changes by running `npm run build` (TypeScript errors surface here) and manually testing on `localhost:3000`.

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
- **Duplicate transaction prevention**: `addTransactions()` uses `WHERE NOT EXISTS` matching on `(date, description, amount, type, account_name, user_id)`.

### File Upload Pipeline (`src/app/api/upload/route.ts`)

Two paths depending on file type:

**PDF** → `parsePDFWithMistral()` in `src/lib/pdf-mistral-parser.ts`
- Mistral OCR (`mistral-ocr-latest`) extracts markdown per page
- Mistral Chat (`mistral-small-latest`) converts markdown → structured JSON (date, description, amount, type, **category**)
- Requires `MISTRAL_API_KEY`; throws if not set for PDF uploads

**Excel / CSV** → `parseExcelTransactions()` in `src/lib/parser.ts` (keyword-based), then `categorizeTransactionsWithMistral()` in `src/lib/categorizer.ts`
- Mistral categorises in batches of 50 via `mistral-small-latest`
- Falls back to keyword matching silently if `MISTRAL_API_KEY` is absent or the API call fails

**ZIP**: extracted with `adm-zip`, each supported file processed individually.

### Dashboard data flow

`src/app/page.tsx` (client component) → `GET /api/dashboard?year=YYYY` → `src/app/api/dashboard/route.ts` → raw SQL aggregations → `DashboardData` type.

The Insights page (`src/app/insights/page.tsx`) also hits `/api/dashboard` but passes `?month=YYYY-MM` instead.

### UI patterns

- **Theme**: `ThemeProvider` in `src/components/theme-provider.tsx` stores dark/light in `localStorage` and sets `data-theme` on `<html>`. CSS variables in `globals.css` drive all colours — use `var(--foreground)`, `var(--card)`, etc., never hard-coded colours.
- **Sidebar on mobile**: renders a fixed `h-14` top bar with a hamburger button; desktop gets the fixed `w-64` left sidebar. `layout.tsx` applies `pt-14 lg:pt-0` and `lg:ml-64` accordingly.
- **Transaction table**: full 12-column grid on `md+`; card-per-row layout on mobile (both are in `spending/page.tsx`, toggled with `hidden md:block` / `md:hidden`).

### Password reset

`POST /api/auth/forgot-password` → generates `crypto.randomBytes(32)` token, stores in `password_reset_tokens` table (1 hr TTL), sends email via **Resend API** (`fetch` — no SDK). Falls back to `console.log` if `RESEND_API_KEY` is not set.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Supabase PostgreSQL pooler URL |
| `AUTH_SECRET` | Yes | NextAuth JWT signing secret (`openssl rand -base64 32`) |
| `AUTH_URL` | Yes | Full deployment base URL |
| `AUTH_TRUST_HOST` | Yes | Set `true` on Vercel |
| `MISTRAL_API_KEY` | Yes for PDF | OCR + categorisation; Excel/CSV degrades to keyword fallback without it |
| `RESEND_API_KEY` | No | Transactional email for password reset; logs to console if absent |
