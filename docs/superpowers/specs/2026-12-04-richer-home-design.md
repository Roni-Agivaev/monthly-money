# Richer home page — design

Date: 2026-12-04 · Status: approved in brainstorming, awaiting spec review

## Why

The Overview feels empty. Part of that is data: only one month is saved, and the history sections (usual month, range strip, records, ghost lines, Plot twists) need 2–3 months. The owner will import older exports. The rest is design: with one month there is little to look at and nothing to do.

The owner wants a mix of three things:
- spending less
- spending on what's worth it
- learning more about their own habits

They are also happy to tap now and then. The chosen direction is **B. Richer dashboard**: keep today's Overview and add five cards.

### Research behind the cards

- **Cards weaken the "pain of paying".** Paying by card hurts less than paying cash, so the spending brakes get weaker (Prelec & Loewenstein 1998, "The Red and the Black"). Yearly framing and "small purchases add up" make repeated costs visible again.
- **Comparing with your own past spending reduces discretionary spending.** The effect is strongest in tempting categories (restaurants, entertainment, clothing) and lasts for months (Levi, *JFQA* 2025, "Personal financial information presentation and consumer spending"). That's why Habits and Worth it? focus on the Optional group.
- **People with budgets rarely check them** (CFPB, "Consumer insights on managing spending"). So the target is checked for the owner, right on the home page.
- **Spending on what you value buys more happiness than spending less across the board** (Dunn & Norton, *Happy Money*). That's the reason for the Worth it? ratings.

## Constraint: exports arrive after the month

Data arrives as monthly (sometimes mid-month) exports, not live. Every card is about the selected month, looking back. Nothing pretends to be a real-time budget.

## The five cards

Order on a phone (one column):
1. the hero, as today
2. **Target**
3. Pace and Month split, as today
4. Still on the way, as today
5. Worth a second look, as today
6. **Worth it?**
7. **Habits per year**
8. **Small purchases**
9. **When you spend**

From 1024px up, the new cards after "Worth a second look" sit in two columns, the same grid as Pace and Split. Every card reuses the existing `.card` style, icons, colours and the playful tone. Any card without enough data hides itself, with no empty placeholders.

### 1. Monthly target (owner input)

- **Engine:** `targetFor(targets, month)` returns the target that applies to `month`: the row with the latest `month_from` ≤ `month`, or null.
- **Engine:** `targetProgress(total, target, partial, lastDay, daysInMonth)` returns `{ share, over, projected }`.
  - `share = total / target`
  - `over = total - target` (negative means under)
  - `projected = round(total / lastDay * daysInMonth)` only while the month is partial (as `freshness()` defines it), otherwise null
- **Engine:** `suggestTarget(tx, rules, month)`:
  - the `typical().median`, rounded to the nearest ₪100
  - otherwise the latest complete month's total × 0.9, rounded to ₪100
  - otherwise null
- **UI, no target yet:**
  - the title "Set a monthly target"
  - one line explaining it
  - a primary button "Set ₪{suggestion}" (hidden when the suggestion is null)
  - a number field with a "Set" button, which accepts whole shekels from 100 to 1,000,000
- **UI, target set:**
  - a ring at `min(share, 1)` with "₪6,240 of ₪7,000"
  - an `89%` label, or "₪420 over" in the bad colour
  - while partial: "At this pace you'll end near ₪7,400."
  - a "Change" text button that reopens the field, prefilled
- **Saving:** a new target is stored with `month_from` = the selected month, so earlier months keep their old target. Saving the same month again replaces that row.

### 2. Worth it? (owner input)

- **Engine:** `worthCandidates(md, ratings, n = 3)` picks this month's posted purchases (`purchases()`: charged, not refund-paired):
  - Optional group only
  - `amt ≥ 30`
  - not yet rated
  - sorted by amount descending, then date
  - the first `n` are returned
- **Engine:** `worthTally(md, ratings)` returns `{ ratedTotal, notWorthTotal, rated, unrated, topNotWorth: {merchant,total}[] (≤3) }` for this month's Optional purchases with `amt ≥ 30`.
- **UI:**
  - The card shows up to 3 rows: merchant (`<bdi>`), date and amount, with two buttons, **Worth it** and **Not really**. Each button is ≥44px.
  - A tap saves the rating. The row leaves with a short slide (no slide under `prefers-reduced-motion`) and the next candidate takes its place.
  - **Tally line:** "You've rated ₪2,100 this month — ₪380 wasn't worth it (WOLTISH, ZARA-ISH)."
  - **Nothing left to rate:** "All rated. ₪380 wasn't worth it this month." When everything was worth it, the line says so instead.
  - The card hides itself when the month has no candidates and no ratings.
- **Details sheet:** the purchase details sheet (`details.ts`) gets the same two buttons, showing the current choice and letting it be changed. A third option, "Clear", removes the rating.

### 3. Habits per year (no input)

- **Engine:** `habits(md, n = 4)` works on Optional-group purchases this month, grouped by merchant.
  - A habit is a merchant with ≥3 visits. Habits are sorted by total, descending, and the top `n` are kept.
  - Each habit has:
    - `{ merchant, visits, total, avg }`
    - `yearly = total * 12`
    - `saving`: when `visits ≥ 8`, `round(avg * 52)` with the copy "One visit fewer a week saves ≈ ₪X a year"; otherwise `round(avg * 12)` with "One visit fewer a month saves ≈ ₪X a year".
  - Each habit also carries a `per` field, `'week' | 'month'`, for the copy.
- **UI:**
  - Rows show the merchant, "{visits} visits · ₪{total} this month ≈ ₪{yearly} a year", and the saving line underneath in muted text.
  - Tapping a row drills to Transactions filtered to that merchant (the existing `merchant` filter).

### 4. Small purchases add up (no input)

- **Engine:** `smallPurchases(md, limit = 50)` returns `{ count, total, share, top: {merchant,total,count}[] (≤3) }`.
  - It counts posted purchases (charged, not refund-paired) with `amt < limit` that are not recurring (`isSubscription` false).
  - `share` is `total` divided by the month's posted total.
  - The card hides itself when `count < 5`.
- **UI:**
  - "{count} purchases under ₪50 came to ₪{total} — {share}% of your month."
  - Then the top 3 places.
  - Tapping the card drills to Transactions with a new `maxAmount: 50` filter.

### 5. When you spend (no input)

- **Engine:** `weekdays(md)` returns 7 entries, Sunday first: `{ weekday, total, days, avg }`.
  - `days` counts the dates in this month up to `lastDataDay` (the whole month when complete) that fall on that weekday.
  - `avg = total / days` (0 when `days` is 0).
  - Only posted purchases count.
  - Also returns `busiest`, the entry with the highest `avg`.
  - The card hides itself when `lastDataDay < 14`.
- **Engine:** `weekOfMonth(tx, rules)` gives the average spend for days 1–7, 8–14, 15–21 and 22+ across complete months. It returns null with fewer than 3 complete months.
- **UI:**
  - **Weekday strip:** a 7-cell strip with shading proportional to `avg`, each cell labelled with its weekday letter, and the busiest day outlined.
  - **Headline:** "Thursdays cost you most — ₪310 on an average Thursday."
  - **Week-of-month line**, when available: "Your first week runs ₪X above your last."
  - **Drill-down:** tapping a cell opens Transactions with a new `weekday` filter.
  - **Accessibility:** each cell has an accessible label with the weekday name and its average.

## Data

Two new tables are added to `supabase/schema.sql` and applied to the project as a migration. Both use the same RLS policy pattern as the existing tables:

```sql
create table public.targets (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month_from text not null,          -- 'YYYY-MM'
  amount numeric not null check (amount > 0),
  primary key (user_id, month_from)
);
create table public.ratings (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tx_id text not null,               -- transactions.id, stable across re-imports
  worth boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, tx_id)
);
```

- **Loading:** both tables load with transactions. `State` gains `targets: {month_from, amount}[]` and `ratings: Map<string, boolean>`.
- **Saving:** writes are upserts, and clearing a rating is a delete.
- **Deleting:** there is no "delete all data" action in Settings today. Both tables cascade when the account is deleted.
- **Transactions filters:** two new filters join the existing filter state: `maxAmount: number | null` and `weekday: number | null`. Both show as removable chips, both are applied in `filterTransactions`, and both are cleared by the same drill-reset as the others.

## Errors and edge cases

- **Saving fails** (target or rating): the UI rolls back to the previous state and shows a short inline message ("Couldn't save — try again"), using `errorText`.
- **Cards that hide themselves:** each card hides when there isn't enough data. The thresholds are listed per card above.
- **Selected month earlier than the first target:** the Target card shows the "set" state, and the saved target applies only from the selected month.
- **Rated purchase removed by a later import:** an orphaned rating doesn't break anything; it is simply ignored.
- **Copy:** all copy uses `<bdi>` for merchant names, and amounts go through `ils()`.

## Testing

- Vitest tests come first for every engine function: `targetFor`, `targetProgress`, `suggestTarget`, `worthCandidates`, `worthTally`, `habits`, `smallPurchases`, `weekdays` and `weekOfMonth`. They cover:
  - edge cases: empty months, partial months, fewer than 3 complete months, refund-paired charges and pending rows
  - the visit-count threshold for the what-if wording
- Store and filter tests for `maxAmount` and `weekday`.
- **UI checks:**
  - the demo page at 375px, 1024px and 1280px, in light and dark
  - setting a target, rating purchases, and drilling down from each card
- **Detector:** the Impeccable detector on the source and on the 390×844 demo URL.
- **Gates:** `tsc` clean, all tests green, and the dummy-env build passes.

## Out of scope

- Category budgets
- Live budgets and notifications
- Weekly check-in reminders
- A guided monthly review flow (approach A)
- Comparisons with other people
