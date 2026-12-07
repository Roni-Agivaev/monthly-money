# Next month plan — design

Date: 2026-12-07 · Status: approved in brainstorming

## Why and the research behind it

The owner asked for a way to plan next month. Four findings shape the design:

- **Budget fallacy.** People underestimate next month's spending by about 30% (Peetz & Buehler 2009). Thinking through specific upcoming purchases shrinks the gap. Unusual purchases are the ones people forget most (Sussman & Alter 2012). So the plan starts pre-filled from real data, has a line for known extras, and has a buffer for the unexpected.
- **Mental budgeting.** A budget set for a few categories does lower spending in them (Heath & Soll 1996). Constant budget checking can backfire, so the app offers at most 4 pots and a once-a-month review.
- **Fresh start effect.** People are most likely to start a goal right after a landmark like the start of a month (Dai, Milkman & Riis 2014). So the Overview prompts for a plan when a month is complete.
- **Sinking funds.** Irregular costs are best smoothed monthly. The buffer stands in for this.

## What gets planned

The plan is for the month after the latest posted month (`addMonths(defaultMonth(tx), 1)`), whatever month the owner is viewing.

## Engine (`src/insights/plan.ts`, pure, tested first)

### Types

```ts
interface PlanPot { category: string; cap: number }
interface PlanExtra { name: string; amount: number }
interface SavedPlan { month: string; pots: PlanPot[]; extras: PlanExtra[]; buffer: number }
interface FixedLine { label: string; kind: 'Bill' | 'Subscription' | 'Installment'; amount: number; note: string | null }
interface EverydayLine { category: string; group: Group; usual: number }
interface Forecast {
  month: string; latest: string; basedOn: string[];
  fixed: FixedLine[]; fixedTotal: number;
  everyday: EverydayLine[]; everydayTotal: number;
  buffer: number; usualMonth: number;
}
```

### Base months

The base months are the last 3 or fewer complete months up to and including `latest`. When no month is complete, the base is `[latest]`. The UI says when the plan rests on a single month.

### `forecast(tx, rules)` builds the forecast

Returns null when there is no data.

- **Fixed costs: recurring.** Taken from `recurring(tx, rules, latest)`, for items in states `active`, `new`, `due` or `pending`. The amount is `amount ?? prevAmount`, and items with neither are skipped. Each line uses `label` = merchant and `kind` from the item.
- **Fixed costs: installments.** Taken from `installments(tx, latest)`. Each line is `kind` `'Installment'`, with `note` `payment N of M`, where N = `of − monthsBetween(month, endsMonth)`. A plan is included only when its `endsMonth ≥ month`.
- **Fixed costs: order.** Lines are sorted by amount, descending.
- **Everyday spending.** This covers purchases in the base months that are:
  - not `subscription`
  - not installments
  - below the one-off threshold, where the threshold is `max(1000, p95 of all purchases)` (the same rule as `typical`)

  For each category, `usual` is the median of its per-month totals across the base months, counting a missing month as 0. Only `usual > 0` is kept, sorted descending.
- **Buffer.** The mean per base month of the one-off purchases (≥ threshold, not installments, not subscriptions), rounded to the nearest ₪50.
- **`usualMonth`.** The median posted total of the base months.

### `planTotal(f, plan)` adds up the plan

`plan` is `{ pots, extras, buffer }`.

- **Total:** `fixedTotal` + the everyday lines (a pot's `cap` replaces that category's `usual`) + the sum of the extras + `buffer`.
- **Returned:** `{ total, everyday }`.
- **Rounding:** every amount is rounded with `round2`.

### `suggestCap(usual)` suggests a pot cap

It returns `round(usual × 0.9 / 10) × 10`.

### `planReview(md, plan)` compares the plan with the month

`md` is the planned month's `MonthData`, and `plan` includes its `total`.

- **Returned:** `{ planned, spent, pots: { category, cap, spent }[], extras }`.
- **`spent`:** the posted total.
- **A pot's `spent`:** posted rows in that category that are not subscriptions and not installments.

## Data

A new table with the same RLS pattern as the existing tables:

```sql
create table public.plans (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  pots jsonb not null default '[]',
  extras jsonb not null default '[]',
  buffer numeric not null default 0 check (buffer >= 0),
  total numeric not null check (total > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);
```

- **Saving:** `savePlan(plan)` upserts the plan, then upserts `targets(month_from = plan.month, amount = total)`. So the existing Target card tracks the plan.
- **Store:** `State.plans: (SavedPlan & { total: number })[]`, loaded in `reload()`.

## UI

### Plan tab

A fourth tab, `plan`, labelled "Plan". It renders `renderPlan(st)`.

- **Header:** `Plan {Month}`, with a one-line intro: "Built from your last N months. Adjust anything, then save." It says "your last month" when N = 1.
- **Fixed costs:** a read-only list (label, note, amount) with its total. When the list is empty: "No bills, subscriptions or installments found."
- **Everyday:**
  - Each row shows the category and its usual amount.
  - Optional-group categories get a **Make it a pot** toggle button (`aria-pressed`). When on, a cap field appears, pre-filled with `suggestCap(usual)`.
  - A 5th pot is refused with an inline note: "Up to 4 pots — they work best when there are few."
- **Your extras:** a list of name and amount rows, each with a Remove button, and an add row with name, amount and an "Add" button.
- **The unexpected:**
  - An amount field pre-filled with the buffer.
  - Explanation: "You average ₪X a month on one-offs of ₪T or more." When it's 0: "No big one-offs in your recent months."
- **Total bar** (sticky at the bottom, above the nav):
  - "{Month} plan: ₪X", followed by "· your usual month ₪Y"
  - a **Save plan** button
  - after saving: "Saved — it's your {Month} target now."
  - while the draft differs from the saved plan: "Unsaved changes".
- **Draft state:** kept in a module, so it survives re-renders. It is initialised from the saved plan for that month when one exists. Typing updates the total in place, without a re-render, to keep focus.
- **Validation:**
  - amounts are whole shekels from 0 to 1,000,000
  - an extra's name is 1–40 characters
  - invalid input shows an inline message, and nothing is saved

### Overview: fresh-start prompt

The prompt appears when all of these hold:
- the selected month is the latest
- the latest month is complete
- there is no saved plan for the next month

It's a slim card at the top: "{Next} starts fresh. Plan it — about 2 minutes", with a button that opens the Plan tab.

### Overview: "How the plan went" review

When the selected month has a saved plan, a card appears after the Target card:
- **Title:** "How the plan went", or "Your plan so far" while the month is partial.
- **Total:** spent against planned.
- **Pots:** one bar per pot, showing spent against cap. A bar turns `--bad` when over.
- **Extras:** listed, muted.

## Errors and edge cases

- **Save fails:** an inline message appears and the draft is kept.
- **No data:** the Plan tab shows the empty state, "Add an export first."
- **A pot category missing from the forecast** (when an older plan is reloaded): it stays as a pot line, with usual ₪0.

## Testing

- Vitest tests for `forecast`, `planTotal`, `suggestCap` and `planReview` cover:
  - installments, subscriptions and one-offs
  - a single partial month
  - pot replacement
- An action test for `savePlan` (state updated with both the plan and the target).
- Store defaults for `plans`.
- A UI check in the demo at 375px and 1280px, in light and dark, plus the detector, `tsc`, the tests and the build.
