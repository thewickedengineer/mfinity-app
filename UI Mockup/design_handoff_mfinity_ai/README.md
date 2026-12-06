# Handoff: mFinity — AI-Powered Finance Management

## Overview

mFinity is an existing Next.js + Supabase personal-finance app that ingests bank statements (PDF / CSV / XLSX), categorizes transactions and stores them after user review. This handoff covers a **full UI rework** that turns it from a three-page transaction viewer into a multi-account financial operating system with an AI assistant.

Eleven desktop screens plus three mobile screens are designed. The existing app's three screens (Dashboard, Transactions, Insights) are also included, recreated as-is, so you can diff old against new.

## About the Design Files

The files in this bundle are **design references created in HTML** — prototypes showing intended look and behavior. **They are not production code to copy directly.**

`mFinity AI.dc.html` is a single-file prototype built on a small in-house runtime (`support.js`) that renders an HTML template with `{{ }}` holes against a plain JS class. It is a *specification artifact*: open it in a browser, click through the sidebar, read the inline styles for exact values. Do not port the runtime, the `<sc-for>` / `<sc-if>` / `<x-dc>` tags, or the template syntax.

**Your task is to recreate these screens in the existing mFinity codebase**: Next.js App Router, React 19, TypeScript, Tailwind CSS v4, `lucide-react` icons, `next-auth`, Supabase. Use the app's established patterns — the existing `src/components/sidebar.tsx`, `category-icon.tsx`, `month-picker.tsx`, `theme-provider.tsx` and the `globals.css` CSS-variable theme are the right foundations to extend, not replace.

### How to open the prototype

Serve the folder over HTTP (`npx serve .`) and open `mFinity AI.dc.html`. Opening via `file://` will fail — `support.js` is loaded as a module. Navigate with the left sidebar; the header's phone icon shows mobile screens and "Ask Chanakya" opens the docked assistant panel.

## Fidelity

**High-fidelity.** Final colors, typography, spacing, and layout. Every value in this README is lifted from the prototype's inline styles. Recreate pixel-perfectly, expressing the values through Tailwind utilities and the existing CSS variables rather than hand-written CSS.

Two caveats:
- All data is **realistic invented content**. Do not ship any of the numbers, merchant names, tickers or Chanakya answers.
- The prototype has no real routing, no data layer and no live market data. Interactions are `setState` screen swaps.

---

## Design Tokens

The prototype declares its theme on `#mf` and flips on `[data-theme="light"]`. Map these onto the existing `globals.css` variables — note the reworked palette is **darker and higher-contrast** than the current app's (`#070C16` vs the current `#0d1629`).

### Colors — dark (default)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#070C16` | App background |
| `--panel` | `#0C1425` | Cards, sidebar, table surfaces |
| `--panel2` | `#111C31` | Nested surfaces, table header rows, inputs |
| `--line` | `rgba(255,255,255,.07)` | Standard hairline divider/border |
| `--line2` | `rgba(255,255,255,.14)` | Emphasized border (focused inputs, dashed dropzones) |
| `--ink` | `#E8EEF5` | Primary text |
| `--ink2` | `#93A7C0` | Secondary text, body copy |
| `--ink3` | `#5F7189` | Tertiary — labels, metadata, disabled |
| `--em` | `#10B981` | Accent / positive |
| `--em2` | `#34D399` | Accent hover, active nav text |
| `--emdim` | `rgba(16,185,129,.13)` | Accent fill (active nav, badges, ghost buttons) |
| `--warn` | `#F59E0B` | At-risk, due soon, over-threshold |
| `--bad` | `#EF4444` | Negative amounts, debt, over-budget |
| `--sheen` | `linear-gradient(135deg,rgba(16,185,129,.18),rgba(16,185,129,0) 60%)` | Overlay on hero/AI panels |

### Colors — light (`[data-theme="light"]`)

| Token | Value |
|---|---|
| `--bg` | `#F1F3F1` |
| `--panel` | `#FFFFFF` |
| `--panel2` | `#F7F9F8` |
| `--line` | `rgba(15,23,42,.09)` |
| `--line2` | `rgba(15,23,42,.16)` |
| `--ink` | `#0B1220` |
| `--ink2` | `#54647B` |
| `--ink3` | `#8598AF` |
| `--em` | `#059669` |
| `--em2` | `#10B981` |
| `--emdim` | `rgba(16,185,129,.10)` |
| `--warn` | `#B45309` |
| `--bad` | `#DC2626` |
| `--sheen` | `linear-gradient(135deg,rgba(16,185,129,.14),rgba(16,185,129,0) 60%)` |

Text on an `--em` filled button is `#04140E` (near-black), never white — required for contrast on the green.

### Category colors

Unchanged from the existing `src/components/category-icon.tsx` / `src/lib/types.ts`. Keep that config as the single source of truth:

`investment` `#10b981` · `food_dining` `#f97316` · `shopping` `#8b5cf6` · `health` `#ef4444` · `cafe` `#d97706` · `activities` `#ec4899` · `insurance` `#0284c7` · `education` `#6366f1` · `money_transfer` `#0ea5e9` · `bills_utilities` `#eab308` · `transport` `#14b8a6` · `entertainment` `#a855f7` · `groceries` `#22c55e` · `rent_mortgage` `#64748b` · `salary` `#16a34a` · `interest` `#0891b2` · `dividend` `#059669` · `refund` `#2563eb` · `other` `#94a3b8`

Category icon chips are the category color at **`22` alpha suffix** for the background (e.g. `#22c55e22`) with the icon at full color. Category text chips use the same fill with the color as text.

### Typography

- **Geist** — all UI text. Weights 400 / 500 / 600 / 700.
- **Geist Mono** — every number, ticker, date, file name, account mask, and percentage. Always with `font-variant-numeric: tabular-nums` on figures that sit in a column.

Already available via `next/font/google` in `src/app/layout.tsx`.

| Role | Size | Weight | Tracking | Notes |
|---|---|---|---|---|
| Hero figure (net worth) | `clamp(30px, 4vw, 52px)` | 700 | `-0.045em` | Mono. Cents at `0.5em` in `--ink3` |
| Screen hero figure | `clamp(24px, 2.6vw, 36px)` | 700 | `-0.04em` | Mono |
| Large stat | `clamp(20px, 1.9vw, 27px)` | 700 | `-0.03em` | Mono |
| KPI stat | `clamp(17px, 1.55vw, 24px)` | 600 | `-0.03em` | Mono, `white-space: nowrap` |
| Account balance in list | `19–20px` | 600 | `-0.025em` | Mono |
| Page title (header bar) | `15px` | 600 | `-0.01em` | |
| Card title | `13px` | 600 | — | |
| Nav item | `13.5px` | 500 | — | |
| Body copy | `12.5–13.5px` | 400 | — | `line-height: 1.5–1.65` |
| Table cell | `12–12.5px` | 500/600 | — | |
| Secondary / metadata | `11–11.5px` | 400 | — | `--ink2` or `--ink3` |
| Eyebrow label | `10px` | 700 | `.14em` | `text-transform: uppercase`, `--ink3` |
| Sidebar group label | `9.5px` | 700 | `.18em` | uppercase, `--ink3` |
| Table column header | `9.5px` | 700 | `.13–.14em` | uppercase, `--ink3` |
| Micro badge | `9.5–10.5px` | 600/700 | `.06–.1em` | |

### Spacing, radii, misc

- Page padding `24px`. Card padding `14–22px`. Card gap `14px`.
- Radii: cards `12px`; nested panels `10px`; inputs/buttons/chips `7–9px`; icon chips `6–7px`; small badges `4–5px`; avatar `8px`; phone frame `32px`.
- **No shadows anywhere.** Elevation is expressed purely with `--panel` / `--panel2` and `1px solid var(--line)`.
- Progress bars: `3px` (compact) / `5px` / `6px` / `8px` (goals) tall, `border-radius` = half the height, track `var(--line)`.
- Icon sizes: sidebar `17px`, card headers `13–15px`, icon chips `12–14px`, hero chips `17–21px`.
- Two keyframes only: `mfpulse` (2.4s ease-in-out infinite, opacity .35→1 + scale 1→1.35 — the Chanakya live dot) and `mfrise` (opacity/translateY(10px) entry).
- Custom scrollbars: `7px`, thumb `var(--line2)` at `4px` radius, transparent track.

---

## Global Layout

Three columns: fixed sidebar → main column → optional Chanakya dock.

### Sidebar — `238px`, `position: sticky`, `height: 100vh`, `background: var(--panel)`, `border-right: 1px solid var(--line)`

1. **Brand** (`18px 18px 16px`, bottom hairline): `assets/icon.svg` at `34×34` with `border-radius: 9px`, then a two-line lockup — "mFinity" at `16px/700/-0.02em` and "AI FINANCE OS" at `9px/700`, `.16em` tracking, uppercase, `var(--em)`.
2. **Nav** — scrollable, `16px 12px`, three groups separated by `18px`:
   - **MONEY**: Overview, Accounts, Month view, Transactions, Goals, Import statements
   - **INVEST**: Portfolio, Holding detail, Research (trailing count badge `6`)
   - **INTELLIGENCE**: Chanakya (trailing `6px` pulsing `--em` dot)
   - Item: `9px 10px`, `8px` radius, `13.5px/500`, `11px` gap, icon `17px`. Idle `background: transparent`, `color: var(--ink2)`. **Active**: `background: var(--emdim)`, `color: var(--em2)`, plus a `2px` left border in `var(--em)`.
3. **Footer** (`12px`, top hairline): `30×30` gradient avatar (`linear-gradient(135deg,#34d399,#059669)`, `8px` radius, initial in `#04140E/700/12px`), name `12.5px/600`, sub "3 banks · 7 accounts" `10.5px` `--ink3`, then a `15px` sun/moon theme toggle button in a `1px var(--line)` box.

*Note: "Holding detail" is a nav entry only so every screen is reachable in the prototype. In production it's a route under Portfolio (`/portfolio/[symbol]`), not a nav item.*

### Header — `58px`, `position: sticky`, `top: 0`, `z-index: 4`, `background: var(--bg)`, bottom hairline, padding `0 24px`

Left: page title, `15px/600/-0.01em`, truncating. Right, in order:

1. **Month picker** — only on Month view, Transactions and Goals. `3px` padding, `9px` radius, `var(--panel)` + hairline; chevron buttons flanking `SEP 2026` in mono `12.5px/600`, `.02em`. Absent everywhere else: Overview is a live snapshot, Accounts and Portfolio are position-based, Import and Chanakya aren't period-scoped.
2. **Mobile-designs toggle** — `15px` phone icon, `7px` padding, `8px` radius, hairline box. *Prototype affordance only — drop it in production.*
3. **Ask Chanakya** — `7px 12px`, `8px` radius, `12.5px/600`, `1px solid var(--em)`, `background: var(--emdim)`, `color: var(--em)`, leading `14px` sparkle icon.

### Responsive rule (important)

Every multi-column row uses `grid-template-columns: repeat(auto-fit, minmax(300px, 1fr))` — **not** fixed `fr` tracks. With the Chanakya dock open the main column loses 376px, and fixed tracks collapsed below their content's min-width. KPI strips use `minmax(185–215px, 1fr)`. Wide tables (Transactions, Holdings) sit in an `overflow-x: auto` wrapper with an inner `min-width` (`940px` for Holdings). Hero figures are `clamp()`-ed with `white-space: nowrap`.

---

## Screens

### 1. Overview (`dash`) — default

**Purpose:** answer "where do I stand, and what needs me today" in one screen.

Vertical stack, `14px` gaps:

1. **Hero row** — `auto-fit minmax(300px,1fr)`:
   - **Net worth card** (relative, `overflow: hidden`, `--sheen` overlay): eyebrow "NET WORTH" + a `+4.1% · 30D` pill (`4px 7px`, `5px` radius, `--emdim` fill, `--em` text, mono `10px/600`). Figure `$125,970.19` per the hero spec. Beside it, baseline-aligned, `+$4,962.40` in `--em` with a `14px` up-right arrow. Below: an 80px-tall area sparkline, `viewBox="0 0 600 90"`, `preserveAspectRatio="none"`, `2px` `#10b981` stroke over a vertical gradient fill (`.32` → `0` alpha). Footer strip, `auto-fit minmax(150px,1fr)` divided by hairlines: **Cash** `$24,652.88` · **Card debt** `−$3,831.34` (`--bad`) · **Invested** `$105,148.65`.
   - **"Needs your attention"** card: header has a mono `01` step marker, title, and a count badge (`3`, amber fill). Three rows, each `26px` icon chip + title `12.5px/600` + body `11.5px` `--ink2` + a `flex: none` mono amount. Footer button "Open accounts" with trailing arrow. Content: Visa due in 9 days · Amex statement closing · 3 transactions need review.
2. **Accounts strip** (`02`) — horizontally scrolling row of five buttons, each `flex: 1; min-width: 190px`, hairline-separated: type eyebrow + icon chip, name, balance `19px` mono (negative in `--bad`), a `3px` utilization bar, and a metadata line ("due Oct 3 · 27% used"). Whole card is a click target into Account detail.
3. **Chanakya noticed** + **Income vs spend** — `auto-fit minmax(300px,1fr)`:
   - AI card is bordered `1px solid var(--em)` with the `--sheen` overlay. Three numbered insights: head `12.5px/600`, body `12px` `--ink2` at `1.5` line-height, then a metadata chip and a ghost action button that opens the dock.
   - Bar chart: 12 months, each month a pair of `44%`-wide bars (income `--em`, spend `--ink3` at `.55` opacity), `140px` plot height, `3px` gap within a pair, `6px` between months. Current month's label is `--em`. Legend swatches `8px` squares in the card header.
4. **Category goals** (`04`) + **Recurring · next 30 days** (`05`) — same `auto-fit` pair. Goal row: icon chip, label, `spent / cap` figures, `5px` bar colored by state (`--em` / `--warn` >85% / `--bad` >100%), then a right-aligned percentage in the bar's color. Recurring row: icon chip, name, cadence line, signed amount (income `--em`).

### 2. Accounts (`accounts`)

**Purpose:** the portfolio-of-accounts view, grouped by role.

1. **Four KPI cards** — `auto-fit minmax(200px,1fr)`: Cash on hand, Owing on cards (`--bad`), Invested, and **Due in 14 days** — the last bordered `1px solid var(--warn)` with an amber eyebrow.
2. **Three groups** — Cash / Credit cards / Investments. Each has a header row (uppercase label + mono group total + a hairline rule filling the remaining width), then `auto-fit minmax(300px,1fr)` cards.
3. **Account card**: `34px` icon chip, name `13.5px/600`, mono mask `•••• 4471`, right-aligned balance `20px` mono with a sub-line ("of $8,000 limit"). Credit cards additionally get a utilization block (label + percentage + `5px` bar, `--warn` above 30%) and a `--panel2` due-date strip (clock icon, "Payment due Oct 3", amount). All cards end in a hairline-topped footer: activity summary + an "Open →" link.
4. **Dashed CTA** — full-width `1px dashed var(--line2)`, "Add an account by importing a statement".

### 3. Account detail (`account`) — credit-card instance

**Purpose:** everything about one account, with the payment decision front and center.

1. **Three-panel header** (`auto-fit minmax(260px,1fr)`, hairline-divided):
   - **Identity + balance**: back chevron, icon chip, name, mono `•••• 3007 · credit card`. Balance `38px/700/-0.04em` in `--bad`. Then "$2,184 of $8,000 limit" with `27%`, a `6px` bar, and — the key detail — **a `1px` vertical marker at `left: 30%`** in `--ink2`, captioned "marker at 30% — the line that affects your credit score".
   - **Payment due**: amber eyebrow, amount `26px/700`, then four label/value rows (Statement closes, Due date in `--warn`, Minimum, Interest if carried in `--bad`). Footer: primary "Pay in full" (`--em` fill, `#04140E` text) + secondary "Schedule".
   - **This cycle**: total `26px/700`, "across 41 transactions · 22 days", then a 22-bar daily strip (`56px` tall, `3px` gap, `1px` radius; `--warn` over $200, `--line` for zero-spend days) with `AUG 24` / `SEP 18` end labels.
2. **Body** — `auto-fit minmax(300px,1fr)`:
   - Left column: **Where it went** (six category rows: chip, `104px` fixed label, `5px` bar, `74px` right-aligned amount) and **Recurring on this card** (indigo `#6366F1` repeat icon, monthly total in the header, four rows).
   - Right column: **Transactions** — header with an inline filter input (`190px` min, `--panel2`), ten rows of `44px` mono date + icon chip + description + category chip + `84px` right-aligned amount, and a footer link "See all 41 transactions this cycle".

### 4. Month view (`month`)

**Purpose:** the all-accounts monthly close.

1. **Five-up KPI strip** in one card, `auto-fit minmax(185px,1fr)`, hairline-divided: Income (`--em`), Spend (with a `--warn` delta line), Net (`--em`), Fixed costs, Discretionary.
2. **Daily flow** + **Spend by account** — `auto-fit minmax(300px,1fr)`:
   - Daily flow is a **diverging** 30-day chart: each day is a full-height column split at the midpoint by a `1px` hairline, income growing up in `--em`, spend growing down in `--ink3` (`--warn` above $300). `190px` plot, axis labels SEP 1 / 10 / 20 / 30.
   - Spend by account: a `12px` stacked proportional bar (`6px` radius, `2px` gaps) over a legend of `9px` swatches, name, percentage, amount.
3. **Three columns** — `auto-fit minmax(300px,1fr)`: **Categories** (each row carries a vs-3-month-average delta, `--warn` above +8%, `--em` below −8%, `—` when flat), **Income sources** (name, amount, share bar, cadence note, plus a `--panel2` footer confirming all expected income arrived), **Monthly read** (`--em` border + sheen; a prose paragraph, three icon-led notes, and an "Ask about September" button that opens the dock).

### 5. Transactions (`tx`)

1. **Filter bar**: a `260px`-min search input whose placeholder is a natural-language example (`Search merchant, note, amount — or ask "costco over $100"`) with a trailing `AI` badge, then four dropdown chips (All accounts / All categories / September 2026 / Any amount); the active one is `--emdim` fill + `--em` border and text.
2. **Table** — columns `62px | 1fr | 150px | 132px | 92px | 108px` = Date · Description · Category · Account · Flags · Amount. Rows are **grouped by day** with a sticky-styled `--panel2` subheader carrying the day label ("Today · Sep 18") and that day's net.
3. Row: mono time, icon chip + description, category chip, account, then **flag chips** — `20px` squares, indigo repeat = recurring, amber sparkle = "category needs review" — and a right-aligned mono amount (credits in `--em`).

### 6. Goals (`goals`)

1. **Four KPI cards**: Budgeted, Spent (with a pace comparison), On track `5 of 7`, Streak.
2. **Caps list** (`auto-fit minmax(300px,1fr)`, wider column): each row has an icon chip, label + note, a status pill (On track / At risk / Over by $X, colored to match), and an **inline editable cap** — a `--panel2` box with the mono value and a `11px` pencil. Below: an `8px` progress bar **plus a `2px` vertical projection marker** at the projected-spend position (`var(--ink)` at `.55` opacity), then a mono footer reading `spent X · projected Y · Z left`. Footer button "+ Add a category cap".
3. **Right column**: **Suggested adjustments** (`--em` border + sheen; each has a title, a signed delta, reasoning, and Apply / Dismiss buttons) and **Pattern watch** (three icon-led observations).

### 7. Import statements (`imp`)

1. **Dropzone** (`1px dashed var(--line2)`, centered): `44px` upload chip, "Drop a statement", "PDF, CSV or XLSX from any Canadian bank. Chequing, savings or credit card.", a "Choose file" primary button, and a lock-icon reassurance line "Parsed locally, stored in your Supabase".
2. **Parse summary** — filename + a `Parsed` badge + "4.2s · 63 rows", then `auto-fit minmax(170px,1fr)` facts: Detected account (with mask and type), Period, Auto-categorized `60 of 63` (`--em`), Duplicates skipped. Footer: amber alert + "3 rows scored below 80% confidence — confirm them before saving" + a "Save 63 to Supabase" primary button.
3. **Review queue** — columns `62px | 1fr | 108px | 176px | 96px | 132px` = Date · Raw description (mono) · Amount · **Suggested category** (a dropdown box: icon chip, label, chevron) · **Confidence** (a `4px` bar + percentage; `--em` ≥75, `--warn` ≥55, `--bad` below) · Confirm. Rows under 55% get a `rgba(239,68,68,.04)` tint. The action button reads "Accept" (ghost `--emdim`) at ≥75% and "Confirm" (solid `--em`) below, paired with an X reject button. Header offers "Accept all suggestions".
4. **Recent imports** — file, account, row count, status pill, relative time.

### 8. Chanakya (`chanakya`) — full page

Two columns: `1fr` conversation + `284px` rail. The conversation column is `max-width: 860px`, centered, `28px 32px`.

- **Header**: `30px` sparkle chip, "Chanakya", provenance line "grounded in 412 transactions across 7 accounts · Sep 2025 – Sep 2026".
- **User message**: right-aligned, `max-width: 70%`, `12px 12px 4px 12px` radius, `var(--panel)` + hairline.
- **Answer**: unstyled prose at `13.5px/1.65` with key figures bolded in mono — then an **embedded chart card** ("Projected cash, Oct → Apr", 7 bars, value label above each, `--em` once the $20k target is met and `--warn` for the two risk months) — then two **lever rows** (icon chip, sentence, a mono gain in `--em`) — then provenance chips ("based on 13 months of history", "excludes investment accounts").
- **Composer**: sticky bottom, `--bg` background with a top hairline; an `11px`-radius `--panel` field with a leading `--em` sparkle, the input, and a `28px` `--em` send button.
- **Rail**: "STARTING POINTS" — six tappable full-width questions, hairline-separated — then "RECENT THREADS" with title + relative time.

**Docked variant** (`376px`, right, `sticky`, `100vh`) — same content model, compressed: header with an expand-to-full-page button and a close X; one Q&A exchange including a mini "Aug → Sep by category" delta chart (`82px` label, `6px` bar, signed delta colored by direction); a "TRY NEXT" list of three suggestions; the same composer. Openable from any screen.

### 9. Portfolio (`portfolio`)

1. **KPI header** (one card, `auto-fit minmax(215px,1fr)`, sheen): Market value `$105,148.65` with `+$20,994.95 · +24.9% all time`; Book cost `$84,153.70` / "14 positions · 2 accounts"; Today `−$412.18` (`--bad`); Annual income `$2,184.40` / "2.60% yield on cost".
2. **Allocation** + **Movers today** — `auto-fit minmax(300px,1fr)`:
   - Allocation: a `12px` stacked bar over a five-row legend (swatch, label, one-decimal percentage, amount).
   - Movers: a **diverging** bar per ticker — the bar is right-aligned in its flex track for losers and left-aligned for gainers, width scaled against a ±2.5% domain — with the percentage in `--em`/`--bad` and the position value beside it.
3. **Holdings table** — header has the title, a five-tab segmented control (All / Stocks / ETFs / Bonds / Options), a "prices refreshed 9:41 AM" note and a refresh button. In an `overflow-x: auto` wrapper with `min-width: 940px`. Columns `96 | 1fr | 74 | 90 | 90 | 100 | 122 | 120 | 84`: Symbol (a button into detail) · Name · Qty · Buy · Last · Value · **P/L** (dollars over percentage, both colored) · Account · **Research**.
   The Research cell is the on-demand control, three states: `Fresh` (`--emdim` fill, `--em` border/text), `Refresh` (`--warn` text, ghost) and `Run` (`--ink2`, ghost). Rows are grouped Stocks / ETFs / Bonds & options, each group header carrying its subtotal and P/L.
   Footer: a lock-icon note — "Quotes and fundamentals are fetched only when you open a holding or press Run research — nothing polls in the background."

**All figures reconcile.** The 14 rows sum to exactly $105,148.65 market value and $84,153.70 book cost; group subtotals, the allocation buckets and the KPI header all derive from the same positions. The option row applies a **×100 contract multiplier** (4 contracts @ $5.90 = $2,360.00) and shows its quantity as `4×100`. Preserve this discipline when you wire real data — compute every aggregate from the positions, never store it twice.

### 10. Holding detail (`holding`) — NVDA instance

1. **Three-panel header** (`auto-fit minmax(260px,1fr)`):
   - **Quote**: back chevron, ticker in mono `17px/700`, company name, a `--warn` star (watchlist) button. Price `clamp(26px,2.4vw,34px)` with `−2.84 (−1.53%)` in `--bad` beside it. Then a `auto-fit minmax(130px,1fr)` grid of six label/value pairs (Day range, 52-week, Market cap, P/E, Dividend, Next earnings).
   - **Your position**: value `clamp(20px,1.9vw,27px)`, gain line, then six rows — Shares, Average cost, Book value, Today, **Portfolio weight `13.9%` in `--warn`**, Unrealized P/L.
   - **Lots**: three tax lots (date, qty, `@ price`, gain), which **sum exactly** to the position's book value and P/L.
2. **Deep research panel** — `1px solid var(--em)` + sheen. Header: sparkle, "Deep research", the subtitle "news · insider activity · analyst consensus", and on the right a cost hint "last run Sep 14 · ~8s · 1 credit" next to a solid **Run research** button. Body is `auto-fit minmax(290px,1fr)`, hairline-divided:
   - **Market news** — four items, each a sentiment tag (POS `--em` / NEU `--ink3` / NEG `--bad`), source, relative time, and a headline.
   - **Insider activity** — header shows net 90-day flow; rows have a directional icon chip (trend-up `--em` for buys, trend-down `--bad` for sells), name, role · date, dollar amount and share count.
   - **Analyst consensus** — a `62px` circular rating dial (`3px` `--em` ring, `--emdim` fill, "BUY"), "Moderate buy · 12 months", analyst count and mean target with upside, a five-row distribution (Strong buy → Strong sell, bars scaled to the max), a 3M/12M/3Y horizon segmented control in the card header, and a closing Chanakya note about position concentration.

### 11. Research (`research`)

1. **Search bar**: a `280px`-min field holding a mono ticker, with the hint "stocks · ETFs · bonds · options", plus an "Add to watchlist" ghost button.
2. **Two columns** (`auto-fit minmax(320px,1fr)`, `align-items: start`):
   - **Watchlist** — six rows across stocks, ETFs and bonds: mono ticker, name + asset-class line, price + change, and a rating pill (BUY `--em` / HOLD `--ink2` / SELL `--bad`). The selected row is tinted `--emdim`. Footer "+ Add a symbol".
   - **Selected symbol** — a three-fact header (symbol + exchange badge + company; Last with change; "You own" → "No position / watching since Aug 11"), then **ON-DEMAND RESEARCH**: three independent blocks, each an icon chip, title, a state line, and its own action button.
     - **Market news**: already fetched — "cached 3h ago · 8 items", a ghost **Refresh** button, and two result rows visible (tag, text, relative time).
     - **Insider buys & sells** and **Analyst consensus**: unfetched — "not fetched · ~4s, 1 credit", a solid **Run research** button, no body.
     Footer: "Each block fetches independently and caches for 24 hours. Run all three for ASML: ~12s, 3 credits."

### 12. Mobile designs (`mobile`)

Three `330px`-wide frames (`32px` radius, `1px var(--line2)`) side by side, each with a mock status bar and a four-tab bottom bar (Home / Accounts / Activity / Chanakya; active tab `--em`).

- **Overview**: greeting row, net worth `32px` mono, a `--warn`-bordered due-date alert, four account rows.
- **Card detail**: header with back chevron and mask, a `--panel2` balance block with utilization bar and due date, a full-width "Pay $2,184.32" button, and a four-row cycle category breakdown.
- **Chanakya**: header with the pulsing live dot, a user question, a short answer, an embedded goal-progress card, two follow-up chips, and the composer.

Treat these as the responsive target for the three highest-traffic flows. Hit targets are ≥44px.

---

## Interactions & Behavior

**Implemented in the prototype** (as local state — reimplement as real routing/state):

| Trigger | Result |
|---|---|
| Sidebar item | Screen swap. In production: App Router routes — `/`, `/accounts`, `/accounts/[id]`, `/month`, `/transactions`, `/goals`, `/import`, `/chanakya`, `/portfolio`, `/portfolio/[symbol]`, `/research` |
| Account card / strip tile / "Open →" | Navigate to account detail |
| Holdings ticker or Research button | Navigate to holding detail |
| "Ask Chanakya" (header) | Toggle the `376px` dock; main content reflows (this is why every row is `auto-fit`) |
| Dock expand button | Navigate to the full Chanakya page |
| Theme toggle (sidebar footer) | Flip `data-theme` between `dark` and `light` |
| Insight / lever / "Ask about September" buttons | Open the dock, seeded with that question |

**Specified but not built — you'll need to implement:**

- **Month picker** — previous/next month, refetching the period-scoped screens.
- **Run research** — the core on-demand pattern. Per-block, never automatic: `idle → fetching (spinner in the button, block skeleton) → fresh (timestamp + Refresh) → stale after 24h (amber Refresh) → error (retry affordance)`. Always surface the time and credit cost *before* the click. Never fetch on page load, never poll.
- **Review queue** — per-row Accept / Confirm / reject, category override via the dropdown, "Accept all suggestions", then "Save N to Supabase". Saving should be blocked or warned while sub-80% rows are unconfirmed.
- **Goal caps** — inline editing via the pencil affordance; Apply on a suggested adjustment writes the new cap.
- **Chanakya** — streamed answers, chart/table rendering inside answers, provenance chips reflecting the real query scope, thread persistence.
- **Filters and search** — the transaction chips are decorative; the search field's "AI" badge implies natural-language query parsing.
- **Hover states** — the prototype declares none. Add them: `--panel2` for row hovers, `--em2` for accent-text hovers, a subtle border lift on cards. Keep transitions at 120–160ms ease-out.
- **Loading and empty states** — not designed. Skeletons should be `--panel2` blocks at the final element's dimensions. Empty states (no accounts, no transactions, no holdings) still need design — flag them back if you want them specified.

## State Management

Prototype state is trivially `{ screen, theme, dock, acct }`. Real requirements:

- **Server data** (Supabase, via server components or your existing fetch layer): accounts, transactions, categories, recurring patterns, goals, imports, holdings, lots. The existing `src/app/api/*` routes are the starting point.
- **Derived, never stored**: every aggregate on every screen — net worth, cash, card debt, invested, monthly income/spend/net, category rollups, utilization, allocation, group subtotals, P/L. The reconciliation bugs found in review all came from duplicating a total; compute from the rows.
- **Period selection** — the month cursor, scoped to Month view / Transactions / Goals. URL search param is the right home so views are shareable.
- **UI state** — theme (existing `theme-provider.tsx` + `localStorage`), dock open/closed, active filters, table tab.
- **Research cache** — keyed by `(symbol, block)` with a fetched-at timestamp; 24h TTL drives the Fresh/Refresh/Stale button states. This is the one place a client cache genuinely matters.
- **Chanakya threads** — message history plus the provenance scope each answer was computed against.

## Assets

- `assets/icon.svg` — the mFinity mark, copied from `src/app/icon.svg` in the codebase. Already there; no new assets needed.
- **Icons** — the prototype inlines ~50 `lucide` glyphs as SVG symbols only because it's a single file. **In production use `lucide-react` directly**, which the codebase already depends on. Names used: layout-dashboard, landmark, calendar, receipt-text, flag, upload, briefcase-business, search, sparkles, sun, moon, smartphone, chevron-left/right/down, arrow-right, arrow-up, arrow-up-right, arrow-down-right, clock, circle-alert, check-check, repeat-2, file-text, pencil, x, lock, trending-up, trending-down, star, newspaper, users, scale, refresh-cw, plus, credit-card, piggy-bank, plus the 19 category icons already mapped in `category-icon.tsx`.
- **Fonts** — Geist + Geist Mono, already wired via `next/font/google`.
- **No images or illustrations** are used anywhere in the design.

## Files

| File | What it is |
|---|---|
| `mFinity AI.dc.html` | **The design.** All 11 desktop screens + 3 mobile frames, both themes. Serve over HTTP and click through the sidebar. |
| `mFinity Today.dc.html` | The **existing** app recreated as-is (Dashboard, Transactions, Insights) — for diffing old against new. |
| `support.js` | Runtime for the two files above. **Not for production** — required only to view the prototypes. |
| `assets/icon.svg` | App mark. |

## Notes for implementation

1. **Extend, don't replace.** `sidebar.tsx`, `category-icon.tsx`, `month-picker.tsx`, `theme-provider.tsx` and the `globals.css` variable theme all survive this rework. The sidebar gains grouping; the theme gains a darker palette; the category config is unchanged.
2. **Numbers are the product.** Geist Mono with `tabular-nums` on every figure, right-aligned in tables, and negatives with a true minus (`−`, U+2212) not a hyphen. This is most of what makes the design feel like a financial tool rather than a dashboard template.
3. **Restraint is the visual system.** No shadows, no gradients except the two accent sheens, one accent color, hairline dividers, and `--panel2` for nested surfaces. If something needs emphasis, the answer is a colored border or an `--emdim` fill — not elevation.
4. **On-demand is a promise, not a default.** The lock-icon footers and cost hints exist to make "nothing is fetched until you ask" legible. Don't add background polling, prefetch-on-hover, or auto-refresh to any market-data surface.
5. **Verify aggregates against rows** as part of implementation, the way the Portfolio figures were reconciled here. A total that disagrees with the list beneath it destroys trust faster than any visual defect.
6. **Replace all content.** Every number, merchant, ticker, insight and Chanakya answer in the prototype is invented.
