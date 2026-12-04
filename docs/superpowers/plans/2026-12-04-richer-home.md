# Richer Home Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add five cards to the Overview (Target, Worth it?, Habits per year, Small purchases, When you spend), with the data, filters and tests they need.

**Architecture:**
- **Engine:** pure functions in three new files in `src/insights/` (`target.ts`, `habits.ts`, `worth.ts`). Each is tested first with Vitest.
- **Data:** two new Supabase tables (`targets`, `ratings`) with row-level security. They load with the transactions into `State`.
- **UI:** three new modules (`targetCard.ts`, `worthCard.ts`, `habitCards.ts`) plus a `home.css`, wired into `overview.ts`.
- **Filters:** Transactions gains two filters, `maxAmount` and `weekday`.

**Tech Stack:** Vite, TypeScript (strict), Vitest, supabase-js v2, d3 (only where it already is).

**Spec:** `docs/superpowers/specs/2026-12-04-richer-home-design.md`

## Global Constraints

- Money totals use posted rows (`status !== 'pending'`) via `amt`. "Purchases" means `purchases()`: charged and not refund-paired.
- Engine functions are pure and deterministic. They reuse `src/insights/prep.ts` helpers: `purchases`, `posted`, `sumAmt`, `sumBy`, `round2`, `round4`, `daysInMonth`.
- Merchant names render inside `<bdi>`, and amounts go through `ils()`.
- Craft floor:
  - no eyebrow labels
  - no gradient text
  - no glow shadows
  - no unicode icons (use `src/ui/icons.ts`)
  - contrast ≥ 4.5:1
  - touch targets ≥ 44px
  - motion respects `prefers-reduced-motion`
- Copy follows the playful, plain tone of the existing app.
- Never commit `.env.local`, `demo.html`, `src/demo.ts` or any real export. Do not push.
- Gates:
  - `npx tsc --noEmit` is clean.
  - `npm test` is green.
  - `VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=dummy npx vite build` passes.

---

### Task 1: Target engine

**Files:**
- Create: `src/insights/target.ts`
- Test: `tests/insights/target.test.ts`

**Interfaces:**
- **Produces:**
  - `Target { month_from: string; amount: number }`
  - `targetFor(targets, month): number | null`
  - `targetProgress(total, target, partial, lastDay, days): { share; over; projected }`
  - `suggestTarget(tx, rules, month): number | null`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { suggestTarget, targetFor, targetProgress } from '../../src/insights/target';
import { historyTx } from '../helpers/history';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();

describe('targetFor', () => {
  const targets = [{ month_from: '2026-09', amount: 6000 }, { month_from: '2026-11', amount: 7000 }];
  it('uses the latest target that started on or before the month', () => {
    expect(targetFor(targets, '2026-10')).toBe(6000);
    expect(targetFor(targets, '2026-11')).toBe(7000);
    expect(targetFor(targets, '2026-12')).toBe(7000);
  });
  it('is null before the first target, or with none', () => {
    expect(targetFor(targets, '2026-08')).toBeNull();
    expect(targetFor([], '2026-11')).toBeNull();
  });
});

describe('targetProgress', () => {
  it('reports share and distance for a finished month, with no projection', () => {
    expect(targetProgress(6240, 7000, false, 30, 30)).toEqual({ share: 0.8914, over: -760, projected: null });
  });
  it('projects a partial month linearly', () => {
    expect(targetProgress(3000, 7000, true, 10, 30)).toEqual({ share: 0.4286, over: -4000, projected: 9000 });
  });
});

describe('suggestTarget', () => {
  it('suggests the usual month rounded to ₪100', () => {
    expect(suggestTarget(historyTx(), none, '2026-11')).toBe(400); // median of Aug 200, Sep 400, Oct 2,350
  });
  it('falls back to the latest complete month minus 10%', () => {
    expect(suggestTarget([tx({ date: '2026-11-30', merchant: 'A', amount_ils: 6240 })], none, '2026-11')).toBe(5600);
  });
  it('is null when no month is complete yet', () => {
    expect(suggestTarget([tx({ date: '2026-11-10', merchant: 'A', amount_ils: 500 })], none, '2026-11')).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests.** `npx vitest run tests/insights/target.test.ts`. Expect FAIL (module not found).

- [ ] **Step 3: Implement**

```ts
import type { MerchantRules, Transaction } from '../types';
import { round2, round4 } from './prep';
import { monthTotals, typical } from './stats';

export interface Target { month_from: string; amount: number }
export interface TargetProgress { share: number; over: number; projected: number | null }

/** The target in force for `month`: the one with the latest start on or before it. */
export function targetFor(targets: Target[], month: string): number | null {
  let best: Target | null = null;
  for (const t of targets) if (t.month_from <= month && (!best || t.month_from > best.month_from)) best = t;
  return best ? best.amount : null;
}

export function targetProgress(total: number, target: number, partial: boolean, lastDay: number, days: number): TargetProgress {
  return {
    share: round4(total / target),
    over: round2(total - target),
    projected: partial && lastDay > 0 ? Math.round((total / lastDay) * days) : null,
  };
}

const to100 = (v: number) => Math.round(v / 100) * 100;

/** Usual month, else the latest complete month less 10%; rounded to ₪100. */
export function suggestTarget(tx: Transaction[], rules: MerchantRules, month: string): number | null {
  const ty = typical(tx, rules, month);
  const v = ty ? ty.median : (monthTotals(tx, rules).filter((m) => m.complete && m.month <= month).at(-1)?.total ?? 0) * 0.9;
  const r = to100(v);
  return r > 0 ? r : null;
}
```

- [ ] **Step 4: Run the tests.** Expect PASS.
- [ ] **Step 5: Commit.** `git add src/insights/target.ts tests/insights/target.test.ts && git commit -m "feat(engine): monthly target lookup, progress and suggestion"`

### Task 2: Habits, small purchases, weekdays

**Files:**
- Create: `src/insights/habits.ts`
- Test: `tests/insights/habits.test.ts`

**Interfaces:**
- **Produces:**
  - `habits(md, n = 4): Habit[]`
  - `smallPurchases(md, limit = 50): Small`
  - `weekdays(md): { days: WeekdayRow[]; busiest: WeekdayRow | null }`
  - `weekOfMonth(tx, rules): { label: string; perDay: number }[] | null`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { habits, smallPurchases, weekdays, weekOfMonth } from '../../src/insights/habits';
import { prepMonth } from '../../src/insights/prep';
import { historyTx } from '../helpers/history';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();
const EAT = 'Restaurants & cafés';
const d = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;

/** November 2026 (complete): Cafe 8×25, Bar 60+40+50, a refunded Bar 45, Pizza 2×30, Super 6×100 (Essentials). */
function nov() {
  return [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => tx({ date: d(n), merchant: 'Cafe', category: EAT, amount_ils: 25 })),
    tx({ date: d(10), merchant: 'Bar', category: EAT, amount_ils: 60 }),
    tx({ date: d(11), merchant: 'Bar', category: EAT, amount_ils: 40 }),
    tx({ date: d(12), merchant: 'Bar', category: EAT, amount_ils: 50 }),
    tx({ date: d(20), merchant: 'Bar', category: EAT, amount_ils: 45 }),
    tx({ date: d(21), merchant: 'Bar', category: EAT, amount_ils: -45 }),
    tx({ date: d(13), merchant: 'Pizza', category: EAT, amount_ils: 30 }),
    tx({ date: d(14), merchant: 'Pizza', category: EAT, amount_ils: 30 }),
    ...[15, 16, 17, 18, 19, 30].map((n) => tx({ date: d(n), merchant: 'Super', category: 'Groceries', amount_ils: 100 })),
  ];
}
const md = () => prepMonth(nov(), none, '2026-11');

describe('habits', () => {
  it('turns optional places visited 3+ times into yearly costs and a what-if', () => {
    expect(habits(md())).toEqual([
      { merchant: 'Cafe', visits: 8, total: 200, avg: 25, yearly: 2400, saving: 1300, per: 'week' },
      { merchant: 'Bar', visits: 3, total: 150, avg: 50, yearly: 1800, saving: 600, per: 'month' },
    ]);
  });
  it('keeps the top n', () => {
    expect(habits(md(), 1).map((h) => h.merchant)).toEqual(['Cafe']);
  });
});

describe('smallPurchases', () => {
  it('counts purchases under the limit and their share of the month', () => {
    expect(smallPurchases(md())).toEqual({
      count: 11, total: 300, share: 0.297,
      top: [{ merchant: 'Cafe', total: 200, count: 8 }, { merchant: 'Pizza', total: 60, count: 2 }, { merchant: 'Bar', total: 40, count: 1 }],
    });
  });
  it('leaves out subscriptions', () => {
    const rows = [tx({ date: d(3), merchant: 'Stream', category: 'Telecom', tx_type: 'הוראת קבע', amount_ils: 30 })];
    expect(smallPurchases(prepMonth(rows, none, '2026-11')).count).toBe(0);
  });
});

describe('weekdays', () => {
  it('averages purchases per weekday over the month and finds the busiest', () => {
    const w = weekdays(md());
    expect(w.days.map((r) => r.days)).toEqual([5, 5, 4, 4, 4, 4, 4]); // Nov 2026 starts on a Sunday
    expect(w.days[0]).toEqual({ weekday: 0, total: 125, days: 5, avg: 25 }); // Cafe on 1, 8; Pizza? no; Super 15 → 25+25+? see below
    expect(w.busiest?.weekday).toBe(w.days.reduce((b, r) => (r.avg > b.avg ? r : b)).weekday);
  });
  it('counts only days up to the last posted day of a partial latest month', () => {
    const w = weekdays(prepMonth([tx({ date: d(10), merchant: 'A', category: EAT, amount_ils: 70 })], none, '2026-11'));
    expect(w.days.reduce((s, r) => s + r.days, 0)).toBe(10);
  });
});

describe('weekOfMonth', () => {
  it('needs three complete months', () => {
    expect(weekOfMonth(nov(), none)).toBeNull();
  });
  it('averages spend per day in each week of the month across complete months', () => {
    const out = weekOfMonth(historyTx(), none)!; // Aug, Sep, Oct complete
    expect(out.map((b) => b.label)).toEqual(['1–7', '8–14', '15–21', '22+']);
    expect(out.reduce((s, b) => s + b.perDay, 0)).toBeGreaterThan(0);
  });
});
```

> The Sunday expectation must be computed during Step 4. Sundays in Nov 2026 are the 1st, 8th, 15th, 22nd and 29th. Purchases on those days: Cafe 25 (1st), Cafe 25 (8th), Super 100 (15th). Total 150, avg 30. Use `{ weekday: 0, total: 150, days: 5, avg: 30 }`.

- [ ] **Step 2: Run the tests.** `npx vitest run tests/insights/habits.test.ts`. Expect FAIL.

- [ ] **Step 3: Implement**

```ts
import type { MerchantRules, Transaction } from '../types';
import { daysInMonth, posted, purchases, round2, round4, sumAmt, sumBy, toRows, type MonthData, type Row } from './prep';
import { freshness, monthTotals } from './stats';

export interface Habit { merchant: string; visits: number; total: number; avg: number; yearly: number; saving: number; per: 'week' | 'month' }
export interface Small { count: number; total: number; share: number; top: { merchant: string; total: number; count: number }[] }
export interface WeekdayRow { weekday: number; total: number; days: number; avg: number }

/** Optional-group places visited 3+ times this month, as yearly costs with a "one fewer" saving. */
export function habits(md: MonthData, n = 4): Habit[] {
  const by = new Map<string, Row[]>();
  for (const r of purchases(md.rows)) if (r.group === 'Optional') by.set(r.merchant, [...(by.get(r.merchant) ?? []), r]);
  return [...by]
    .filter(([, rs]) => rs.length >= 3)
    .map(([merchant, rs]): Habit => {
      const total = sumAmt(rs), visits = rs.length, avg = round2(total / visits);
      const per = visits >= 8 ? 'week' : 'month';
      return { merchant, visits, total, avg, yearly: Math.round(total * 12), saving: Math.round(avg * (per === 'week' ? 52 : 12)), per };
    })
    .sort((a, b) => b.total - a.total || a.merchant.localeCompare(b.merchant))
    .slice(0, n);
}

/** Non-recurring purchases under `limit`, their share of the month's posted total, and the top 3 places. */
export function smallPurchases(md: MonthData, limit = 50): Small {
  const small = purchases(md.rows).filter((r) => r.amt < limit && !r.subscription);
  const month = sumAmt(posted(md.rows));
  const total = sumAmt(small);
  return {
    count: small.length,
    total,
    share: month > 0 ? round4(total / month) : 0,
    top: sumBy(small, (r) => r.merchant).slice(0, 3)
      .map(([merchant, t]) => ({ merchant, total: t, count: small.filter((r) => r.merchant === merchant).length })),
  };
}

const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Purchases per weekday (0 = Sunday), averaged over that weekday's days so far this month. */
export function weekdays(md: MonthData): { days: WeekdayRow[]; busiest: WeekdayRow | null } {
  const rows: WeekdayRow[] = Array.from({ length: 7 }, (_, weekday) => ({ weekday, total: 0, days: 0, avg: 0 }));
  if (!md.month) return { days: rows, busiest: null };
  const fr = freshness(md);
  const end = fr.partial ? fr.lastDay : daysInMonth(md.month);
  for (let d = 1; d <= end; d++) rows[weekdayOf(`${md.month}-${String(d).padStart(2, '0')}`)].days++;
  for (const r of purchases(md.rows)) if (Number(r.date.slice(8)) <= end) rows[weekdayOf(r.date)].total += r.amt;
  for (const r of rows) { r.total = round2(r.total); r.avg = r.days ? round2(r.total / r.days) : 0; }
  const busiest = rows.reduce<WeekdayRow | null>((b, r) => (r.total > 0 && (!b || r.avg > b.avg) ? r : b), null);
  return { days: rows, busiest };
}

const BUCKETS: [string, number, number][] = [['1–7', 1, 7], ['8–14', 8, 14], ['15–21', 15, 21], ['22+', 22, 31]];

/** Purchases per day in each week of the month, pooled over complete months; null with fewer than 3. */
export function weekOfMonth(tx: Transaction[], rules: MerchantRules): { label: string; perDay: number }[] | null {
  const done = monthTotals(tx, rules).filter((m) => m.complete).map((m) => m.month);
  if (done.length < 3) return null;
  const rows = purchases(toRows(tx, rules)).filter((r) => done.includes(r.month));
  return BUCKETS.map(([label, from, to]) => {
    const days = done.reduce((s, m) => s + Math.max(0, Math.min(to, daysInMonth(m)) - from + 1), 0);
    const total = sumAmt(rows.filter((r) => { const d = Number(r.date.slice(8)); return d >= from && d <= to; }));
    return { label, perDay: days ? round2(total / days) : 0 };
  });
}
```

- [ ] **Step 4: Run the tests.** Fix the Sunday expectation per the note, then expect PASS.
- [ ] **Step 5: Commit.** `feat(engine): habits per year, small purchases, weekday and week-of-month patterns`

### Task 3: Worth-it engine

**Files:**
- Create: `src/insights/worth.ts`
- Test: `tests/insights/worth.test.ts`

**Interfaces:**
- **Produces:**
  - `Ratings = Map<string, boolean>`
  - `WORTH_MIN = 30`
  - `worthCandidates(md, ratings, n = 3): Row[]`
  - `worthTally(md, ratings): WorthTally`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import { worthCandidates, worthTally } from '../../src/insights/worth';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();
const EAT = 'Restaurants & cafés';
function rows() {
  return [
    tx({ id: 'a', date: '2026-11-02', merchant: 'Shoes', category: 'Fashion', amount_ils: 400 }),
    tx({ id: 'b', date: '2026-11-03', merchant: 'Bar', category: EAT, amount_ils: 120 }),
    tx({ id: 'c', date: '2026-11-04', merchant: 'Cafe', category: EAT, amount_ils: 20 }),       // under ₪30
    tx({ id: 'd', date: '2026-11-05', merchant: 'Super', category: 'Groceries', amount_ils: 300 }), // Essentials
    tx({ id: 'e', date: '2026-11-06', merchant: 'Wolt', category: EAT, amount_ils: 90 }),
    tx({ id: 'f', date: '2026-11-07', merchant: 'Wolt', category: EAT, amount_ils: 90 }),
    tx({ id: 'g', date: '2026-11-08', merchant: 'Toy', category: 'Leisure & sport', amount_ils: 60 }),
    tx({ id: 'h', date: '2026-11-09', merchant: 'Toy', category: 'Leisure & sport', amount_ils: -60 }), // refunds g
  ];
}
const md = () => prepMonth(rows(), none, '2026-11');

describe('worthCandidates', () => {
  it('offers the biggest unrated optional purchases of ₪30+', () => {
    expect(worthCandidates(md(), new Map()).map((r) => r.id)).toEqual(['a', 'b', 'e']);
  });
  it('skips rated ones and breaks ties by date', () => {
    expect(worthCandidates(md(), new Map([['a', true], ['b', false]])).map((r) => r.id)).toEqual(['e', 'f']);
  });
});

describe('worthTally', () => {
  it('sums what was rated and what was not worth it', () => {
    expect(worthTally(md(), new Map([['a', true], ['e', false], ['f', false], ['zzz', false]]))).toEqual({
      ratedTotal: 580, notWorthTotal: 180, rated: 3, unrated: 1, topNotWorth: [{ merchant: 'Wolt', total: 180 }],
    });
  });
});
```

- [ ] **Step 2: Run the tests.** Expect FAIL.
- [ ] **Step 3: Implement**

```ts
import { purchases, sumAmt, sumBy, type MonthData, type Row } from './prep';

export type Ratings = Map<string, boolean>;
export const WORTH_MIN = 30;
export interface WorthTally { ratedTotal: number; notWorthTotal: number; rated: number; unrated: number; topNotWorth: { merchant: string; total: number }[] }

const pool = (md: MonthData): Row[] => purchases(md.rows).filter((r) => r.group === 'Optional' && r.amt >= WORTH_MIN);

export function worthCandidates(md: MonthData, ratings: Ratings, n = 3): Row[] {
  return pool(md).filter((r) => !ratings.has(r.id))
    .sort((a, b) => b.amt - a.amt || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, n);
}

export function worthTally(md: MonthData, ratings: Ratings): WorthTally {
  const p = pool(md);
  const rated = p.filter((r) => ratings.has(r.id));
  const nope = rated.filter((r) => ratings.get(r.id) === false);
  return {
    ratedTotal: sumAmt(rated), notWorthTotal: sumAmt(nope), rated: rated.length, unrated: p.length - rated.length,
    topNotWorth: sumBy(nope, (r) => r.merchant).slice(0, 3).map(([merchant, total]) => ({ merchant, total })),
  };
}
```

- [ ] **Step 4: Run the tests.** Expect PASS.
- [ ] **Step 5: Commit.** `feat(engine): worth-it candidates and tally`

### Task 4: Data, store and actions

**Files:**
- Modify:
  - `supabase/schema.sql` (append)
  - `src/data/supabase.ts`
  - `src/ui/store.ts`
  - `src/ui/actions.ts`
- Test: `tests/ui/store.test.ts`
- Migration: apply to project `dupyondivgqdjelosbhk` with the Supabase MCP `apply_migration`, name `targets_and_ratings`.

**Interfaces:**
- **Produces:**
  - New `State` fields: `targets: Target[]`, `ratings: Map<string, boolean>`, `maxAmount: number | null`, `weekday: number | null`
  - `saveTarget(month, amount): Promise<void>`
  - `rate(txId, worth: boolean | null): Promise<void>`, which is optimistic and rolls back then rethrows on failure

- [ ] **Step 1: Schema.** Append the SQL from the spec's Data section to `supabase/schema.sql`. Add RLS and policies `"own targets"` and `"own ratings"` in the same pattern as the existing tables. Apply it as the migration.
- [ ] **Step 2: Data functions.** Add them to `src/data/supabase.ts`, reusing `check` and `userId`:

```ts
export async function fetchTargets(): Promise<Target[]> {
  const { data, error, status } = await supabase.from('targets').select('month_from,amount').order('month_from');
  check(error, status);
  return (data ?? []).map((r) => ({ month_from: r.month_from as string, amount: Number(r.amount) }));
}
export async function upsertTarget(month_from: string, amount: number): Promise<void> {
  const user_id = await userId();
  const { error, status } = await supabase.from('targets').upsert({ user_id, month_from, amount }, { onConflict: 'user_id,month_from' });
  check(error, status);
}
export async function fetchRatings(): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  for (let from = 0; ; from += PAGE) {
    const { data, error, status } = await supabase.from('ratings').select('tx_id,worth').order('tx_id').range(from, from + PAGE - 1);
    check(error, status);
    for (const r of data ?? []) out.set(r.tx_id as string, r.worth as boolean);
    if ((data ?? []).length < PAGE) return out;
  }
}
export async function setRatingDb(tx_id: string, worth: boolean | null): Promise<void> {
  const user_id = await userId();
  const { error, status } = worth === null
    ? await supabase.from('ratings').delete().eq('tx_id', tx_id)
    : await supabase.from('ratings').upsert({ user_id, tx_id, worth, updated_at: new Date().toISOString() }, { onConflict: 'user_id,tx_id' });
  check(error, status);
}
```

- [ ] **Step 3: Store tests.** First write failing tests in `tests/ui/store.test.ts`:
  - initial `targets` is `[]`, `ratings.size` is 0, and `maxAmount` and `weekday` are null
  - a month change keeps `weekday` and `maxAmount`
- [ ] **Step 4: Store and actions.** Add the fields to `State` and `initial()`.
  - `reload()` fetches `[tx, rules, targets, ratings]` in parallel.
  - `saveTarget(month, amount)` calls `upsertTarget` and, if the epoch is unchanged, replaces that month's row in `state.targets`.
  - `rate(id, worth)` copies the map, sets or deletes the id, calls `setState`, awaits `setRatingDb`, and on error restores the previous map and rethrows.
- [ ] **Step 5: Gates.** Run `npx tsc --noEmit` and `npm test`. Commit: `feat(data): targets and ratings tables, loaded with transactions`

### Task 5: Transactions filters `maxAmount` and `weekday`

**Files:**
- Modify:
  - `src/ui/filterTx.ts`
  - `src/ui/transactionsTab.ts` (the `CLEARED` object, the chips, and the `filterTransactions` call)
  - `src/ui/overview.ts` (the `reset` in `drill`)
  - `src/ui/insightsTab.ts` (the reset at line ~32)
- Test: `tests/ui/filterTx.test.ts` (add `maxAmount: null, weekday: null` to `base`)

- [ ] **Step 1: Failing tests.**
  - With `maxAmount: 50` on `sampleTx()` for November: only charged rows with `0 < amount_ils < 50` remain. Pending and refunds are excluded.
  - With `weekday: 0`: only rows whose date is a Sunday remain.
- [ ] **Step 2: Implement.** In `filterTransactions` add:
  - `&& (f.maxAmount === null || (t.status === 'charged' && t.amount_ils !== null && t.amount_ils > 0 && t.amount_ils < f.maxAmount))`
  - `&& (f.weekday === null || new Date(`${t.date}T00:00:00Z`).getUTCDay() === f.weekday)`

  Chips: `under ₪50` (label `under ${ils(max)}`), and the weekday as a plural full name ("Thursdays"). Add both keys to every reset object.
- [ ] **Step 3: Gates.** Commit: `feat(transactions): under-amount and weekday filters with chips`

### Task 6: Home cards

**Files:**
- Create:
  - `src/ui/targetCard.ts`
  - `src/ui/worthCard.ts`
  - `src/ui/habitCards.ts`
  - `src/ui/home.css`
- Modify:
  - `src/ui/overview.ts` (placement)
  - `src/ui/details.ts` (worth block)

**Behaviour** (exactly as in the spec, sections 1–5):
- **Target card (`#target`):**
  - **No target:** title "Set a monthly target", one explanatory line, a `.btn-main` "Set ₪{suggestion}" (only when `suggestTarget` isn't null), and a number `<input inputmode="numeric">` with a "Set" `.btn` (whole shekels, 100–1,000,000; invalid input shows an inline message).
  - **Target set:** an SVG progress ring (two circles, `stroke-dasharray`; the ring is `role="img"` with an aria-label), "₪X of ₪Y", a `%` label or "₪Z over" in `--bad`, and, while partial, "At this pace you'll end near ₪P.".
  - **Change:** a "Change" text button reopens the form, prefilled.
  - **Saving:** `saveTarget(selectedMonth, amount)`. On error, show "Couldn't save — {errorText}".
- **Worth card (`#worth`):**
  - **Rows:** up to 3 `worthCandidates`. Each row shows merchant `<bdi>`, `dayLabel`, `ils` and two 44px buttons, "Worth it" / "Not really", with stable ids `worth-{i}-yes` / `worth-{i}-no`.
  - **Tapping:** adds the `leaving` class (a 160ms slide; none under reduced motion), then calls `rate(id, value)`. On error, set the module-level `lastError`, which renders under the list on the next render.
  - **Tally line:** taken from `worthTally`.
  - **Empty or done:** "All rated" when there are no candidates but some ratings exist. The card hides itself when there are no candidates and no ratings.
- **Habits card (`#habits`):** up to 4 rows. Each is a `<button>` that drills to `{tab:'transactions', merchant}`. The card hides itself when the list is empty.
- **Small card (`#small`):** hides itself when `count < 5`. A button drills to `{tab:'transactions', maxAmount: 50}`.
- **Weekdays card (`#weekdays`):**
  - hides itself when `lastDataDay < 14`
  - 7 buttons (Sun–Sat letters), with background opacity from `avg / max`, the busiest outlined, and an aria-label like "Thursday, ₪310 on average"
  - tapping drills to `{tab:'transactions', weekday}`
  - when `weekOfMonth` is available, a line comparing the first and last buckets
- **Placement in `overview.ts`:**
  - `targetCard` comes right after `hero` (and the records row).
  - After `cutSection`, a `.home-cols` grid holds worth, habits, small and weekdays. It's one column below 1024px and two from 1024px up.
- **Details sheet:** a "Worth it?" segmented pair plus a "Clear" text button for charged purchases. It uses `rate()` and shows the current state with `aria-pressed`.

- [ ] **Step 1:** Implement the cards and CSS.
- [ ] **Step 2:** Run `tsc` and the tests.
- [ ] **Step 3:** Commit: `feat(overview): target, worth it, habits, small purchases and weekday cards`

### Task 7: Verify

- [ ] Update the local-only `src/demo.ts` (not committed) so it sets `targets: []` and `ratings: new Map()`. Stub saving so taps work offline. Because `demo.ts` mounts without Supabase, the actions fail there, so check the rollback path too.
- [ ] Look at `http://localhost:5173/demo.html`:
  - 375, 1024 and 1280px, light and dark
  - set a target, rate purchases, and drill from each card
- [ ] Run the Impeccable detector on `src index.html` and on the demo URL at `--viewport 390x844`. Fix real findings.
- [ ] Gates: tsc, tests, dummy build. Commit any fixes.
