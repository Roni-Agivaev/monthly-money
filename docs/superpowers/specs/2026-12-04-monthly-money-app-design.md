# Monthly Money app — design

Date: 2026-12-04
Status: draft for review

## Goal

A personal web app that takes the monthly Excel export from the credit card company and turns it into spending insights — the same insights as the existing "Monthly money" Claude dashboard — on phone and laptop, with history synced between devices.

**User:** one person (the owner). Only this card company's export format needs to be supported.

**Out of scope (YAGNI):** multiple users, other banks/card formats, budgets/goals, bank-account data, push notifications, editing transaction amounts.

## Architecture

| Piece | Choice |
|---|---|
| App | Single-page web app, Vite + TypeScript, installable PWA (phone-first, works on laptop) |
| Hosting | GitHub Pages (static, free) |
| Excel parsing | SheetJS, in the browser — the raw file never leaves the device |
| Charts | d3 v7 |
| Backend | Supabase: Auth + Postgres |
| Sign-in | Email magic link (Google optional later) |
| Keep-alive | GitHub Actions cron, twice a week, makes one small read request with the anon key (returns no rows because of RLS, but counts as activity) so the free project doesn't pause |
| Tests | Vitest |

No custom server. The app talks to Supabase directly with the public anon key; row-level security protects the data.

### Code units

Each unit has one job and can be tested on its own:

- `parse/readWorkbook.ts` — `.xlsx` bytes → raw rows per sheet (SheetJS). Finds the header row by the `תאריך עסקה` cell, maps columns by Hebrew header name, drops title rows, blank rows and `סך הכל` rows.
- `parse/normalize.ts` — raw rows → `Transaction[]` (dates, status, month, category translation, subscription flag, unique key). Pure.
- `parse/categories.ts` — Hebrew → English category table.
- `data/supabase.ts` — client, auth, `fetchTransactions()`, `upsertTransactions()`, `fetchMerchantRules()`, `setMerchantRule()`.
- `data/importPlan.ts` — compares parsed rows with saved rows → `{new, unchanged, updated}` for the preview. Pure.
- `insights/*.ts` — pure functions over `Transaction[]` + chosen month: `summary`, `split`, `cut`, `byCategory`, `daily`, `subs`, `monthly`, `cards`. Ported from the existing dashboard's calcs.
- `ui/*` — tabs, month picker, cards, charts, import sheet, settings.

## Data model

### `transactions`

| Column | Type | Notes |
|---|---|---|
| `id` | text, PK | Unique key (see below) |
| `user_id` | uuid | `auth.uid()`, default |
| `date` | date | Transaction date |
| `month` | text `YYYY-MM` | From transaction date |
| `billing_date` | date, null | `תאריך חיוב` |
| `merchant` | text | Trimmed `שם בית העסק` |
| `category` | text | English, or original Hebrew if unmapped |
| `category_he` | text | Original Hebrew |
| `card` | text | Last 4 digits |
| `tx_type` | text | `סוג עסקה` as given |
| `amount_ils` | numeric, null | `סכום חיוב`; null while pending |
| `original_amount` | numeric | `סכום עסקה מקורי` |
| `original_currency` | text | `מטבע עסקה מקורי` |
| `status` | text | `charged` / `refund` / `pending` |
| `notes` | text, null | `הערות` |
| `updated_at` | timestamptz | |

### `merchant_rules`

| Column | Type | Notes |
|---|---|---|
| `user_id` | uuid | PK part |
| `merchant` | text | PK part |
| `subscription` | boolean | User's override |

### Security

RLS enabled on both tables; one policy each: `user_id = auth.uid()` for select, insert, update, delete.

### Unique key

`id = "date|merchant|signed original amount (2 decimals)|original currency|card|n"` (plain text, no hashing) where `n` is the occurrence index of identical rows within the same file (so two genuine identical purchases on the same day both survive — the real export has several). Amount uses the **original** amount so a pending row and its later billed version get the same key — the billed version updates the pending one. The export lists a refund's original amount as positive, so the sign is taken from `סכום חיוב`; a refund therefore never collides with the charge it cancels. Primary key is `(user_id, id)`.

## Import flow

1. **Pick file** — "+ Add export" button: file picker on phone, also drag-and-drop on laptop.
2. **Read** all sheets. Any sheet with a `תאריך עסקה` header row is read; others are ignored.
3. **Normalize** each row:
   - Date `DD-MM-YYYY` → `YYYY-MM-DD`; `month` from it.
   - **Status:** row from the "approved, not yet charged" sheet (`עסקאות שאושרו וטרם נקלטו`) or with empty `סכום חיוב` → `pending`; `סכום חיוב` < 0 → `refund`; else `charged`.
   - **Category:** translated via the table below; unknown → kept in Hebrew and listed in the import summary.
   - **Subscription (derived at read time, not stored):** true if `merchant_rules` says so; else if `tx_type` is `הוראת קבע`; else if the merchant matches the built-in list (Netflix, Spotify, Anthropic/Claude, PlayStation, Apple, Google, YouTube, Disney, OpenAI…). `חיוב חודשי` does **not** imply subscription.
4. **Preview:** "N new · M already saved · K pending now billed · unknown categories: …". Save / Cancel.
5. **Save:** upsert by `id`.

### Category table (initial)

| Hebrew | English | Group |
|---|---|---|
| מזון וצריכה | Groceries | Essentials |
| מסעדות, קפה וברים | Restaurants & cafés | Optional |
| פנאי, בידור וספורט | Leisure & sport | Optional |
| שירותי תקשורת | Telecom | Optional* |
| חשמל ומחשבים | Electronics | Optional |
| עיצוב הבית | Home | Optional |
| אופנה | Fashion | Optional |
| דלק, חשמל וגז | Fuel & energy | Essentials |
| תחבורה ורכבים | Transport & car | Essentials |
| רפואה ובתי מרקחת | Health & pharmacy | Essentials |
| ביטוח | Insurance | Essentials |
| קוסמטיקה וטיפוח | Personal care | Essentials |
| טיפוח ויופי | Personal care | Essentials |
| שונות | Other | Optional |

\* Group: a subscription is always **Recurring**; otherwise Essentials if the category is in the Essentials list, else **Optional** (same rule as the dashboard). The table grows as unknown categories show up.

### Errors

- No `תאריך עסקה` header in any sheet → "Couldn't find the transactions table in this file." Nothing saved.
- Not an `.xlsx` / unreadable → "This isn't an Excel file the app can read."
- Offline → preview works; Save is disabled with "You're offline — saving will be possible when you're back online."
- Supabase error on save → message shown, nothing partially reported as saved (single upsert call).
- Signed out / session expired → back to sign-in screen with "Your session expired — sign in again, then add the file again." (The magic link opens a fresh page, so an in-memory import can't survive it.)

## Insights (ported from the dashboard)

All for the chosen month unless noted; pending rows are listed but never added to totals; a refund and the charge it exactly cancels (same merchant, opposite amount) are excluded from purchase counts.

- **Summary:** total (charges − refunds), purchases, average per day (days so far for the current, partial month), refunds, change vs previous month, optional total & share, top category and its top 2 merchants, recurring monthly and ×12 yearly, pending list.
- **Split:** Optional / Recurring / Essentials totals and shares.
- **Where to cut:** optional one-offs ≥ ₪150 (not restaurants), eating out total, optional merchants paid ≥ 2 times totalling ≥ ₪50, active subscriptions; top 6 by amount.
- **By category:** total, share, count, change vs previous month, top 3 merchants.
- **Daily:** per-day total, running total, biggest purchase.
- **Recurring:** per merchant: active / pending / cancelled, amount.
- **Monthly:** total per month across all saved data.
- **Cards:** total per card.

## Screens

Bottom tab bar on phone; on laptop (≥ 960px) the same content laid out in 2–3 columns.

1. **Overview** — month picker; hero total with purchases, per day, refunded, ↑/↓ vs last month; one-sentence summary; month pulse (running total); split ring; "Where you could cut" cards; pending strip (only if any).
2. **Insights** — categories (tap → Transactions filtered), recurring charges, day by day (top 3 days labelled), month over month, per card.
3. **Transactions** — search by business, filter by category/card, sort by date/amount; tap a row → details + toggle "subscription" for that business (writes `merchant_rules`).

Header: "+ Add export". Settings: sign out, subscription list, download CSV of all data.

Look: the dashboard's violet → teal → gold gradient style, light and dark mode, `unicode-bidi: plaintext` for Hebrew merchant names.

Empty state (no data yet): a single "Add your first export" call to action.

## Testing

- **Vitest unit tests** on `readWorkbook`, `normalize`, `importPlan` and every `insights/*` function.
- **Fixture:** an `.xlsx` generated in the test itself with SheetJS, with exactly the real export's layout (3 sheets, title rows, Hebrew headers, total rows) and made-up merchants — so no personal data is committed; expected totals are asserted.
- Cases: header detection, total-row skipping, pending sheet, refund pairing, re-import of the same file (0 new), pending → billed update, unknown category, identical same-day purchases.
- Manual check of the UI at phone (375px) and laptop widths, light and dark.

## Setup steps (done once, by the owner)

1. Create a free Supabase project; run the provided SQL (tables + RLS); enable email sign-in; add the GitHub Pages URL as an allowed redirect.
2. Put the Supabase URL and anon key in the app's config (`.env`, public values).
3. Create a GitHub repo; enable Pages; add the keep-alive workflow with the URL/anon key as repo secrets.
