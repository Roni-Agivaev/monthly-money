import { dayLabel, dayRange, ils, monthLabel } from '../lib/format';
import type { MerchantRules, Transaction } from '../types';
import { daysInMonth, posted, prepMonth, purchases, sumAmt, toRows, type MonthData } from './prep';
import { lastDataDay, monthTotals } from './stats';

export interface CalDay { date: string; day: number; weekday: number /*0=Sun*/; total: number; count: number; future: boolean }
export interface Calendar {
  days: CalDay[];
  noSpendDays: number;
  longestNoSpend: { length: number; from: string | null; to: string | null };
  longestNoEatingOut: number;
  busiest: CalDay | null;
}

export interface RecordItem { key: string; label: string; value: string; detail: string; month: string; isNew: boolean; name?: string }

const EATING_OUT = 'Restaurants & cafés';
const GROCERIES = 'Groceries';

/** Longest run of consecutive days matching `test`, as [start index, length]. */
function longestRun<T>(items: T[], test: (x: T) => boolean): [number, number] {
  let best: [number, number] = [-1, 0];
  let start = -1;
  items.forEach((x, i) => {
    if (!test(x)) { start = -1; return; }
    if (start < 0) start = i;
    if (i - start + 1 > best[1]) best = [start, i - start + 1];
  });
  return best;
}

export function calendar(md: MonthData): Calendar {
  if (!md.month) return { days: [], noSpendDays: 0, longestNoSpend: { length: 0, from: null, to: null }, longestNoEatingOut: 0, busiest: null };
  const month = md.month;
  const p = posted(md.rows);
  const lastDay = lastDataDay(md);
  const isLatest = month === md.months.at(-1);

  const days: CalDay[] = Array.from({ length: daysInMonth(month) }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const v = p.filter((r) => r.date === date);
    return {
      date, day: i + 1, weekday: new Date(date + 'T00:00:00Z').getUTCDay(),
      total: sumAmt(v), count: v.filter((r) => r.status === 'charged').length, future: isLatest && i + 1 > lastDay,
    };
  });
  const past = days.filter((d) => !d.future);
  const noSpend = (d: CalDay) => d.count === 0;
  const eatingOut = new Set(p.filter((r) => r.status === 'charged' && r.category === EATING_OUT).map((r) => r.date));
  const [from, length] = longestRun(past, noSpend);

  return {
    days,
    noSpendDays: past.filter(noSpend).length,
    longestNoSpend: { length, from: length ? past[from].date : null, to: length ? past[from + length - 1].date : null },
    longestNoEatingOut: longestRun(past, (d) => !eatingOut.has(d.date))[1],
    busiest: past.reduce<CalDay | null>((b, d) => (d.total > 0 && (!b || d.total > b.total) ? d : b), null),
  };
}

/** Earliest item with the lowest score (ties keep the earlier one). */
const lowest = <T>(items: T[], score: (x: T) => number): T | undefined =>
  items.reduce<T | undefined>((b, x) => (b === undefined || score(x) < score(b) ? x : b), undefined);

/** A record plus the months it was chosen from, so "new" can require beating an earlier month. */
type Candidate = Omit<RecordItem, 'isNew'> & { from: string[] };

export function records(tx: Transaction[], rules: MerchantRules, month: string, today: Date = new Date()): RecordItem[] {
  const rows = toRows(tx, rules);
  const complete = monthTotals(tx, rules).filter((m) => m.complete);
  const out: Candidate[] = [];
  const monthRecord = (key: string, label: string, pick: (m: string) => number, best: 'low' | 'high', include: (m: string) => boolean = () => true) => {
    const pool = complete.filter((c) => include(c.month));
    const m = lowest(pool.map((c) => ({ month: c.month, v: pick(c.month) })), (x) => (best === 'low' ? x.v : -x.v));
    if (m) out.push({ key, label, value: ils(m.v), detail: monthLabel(m.month), month: m.month, from: pool.map((c) => c.month) });
  };
  const totalOf = (m: string) => complete.find((c) => c.month === m)!.total;
  const categoryIn = (category: string) => (m: string) =>
    sumAmt(posted(rows).filter((r) => r.month === m && r.category === category));
  const hasCategory = (category: string) => (m: string) => rows.some((r) => r.month === m && r.category === category);

  monthRecord('lowest-month', 'Lowest month', totalOf, 'low');
  monthRecord('highest-month', 'Highest month', totalOf, 'high');

  const buys = purchases(rows).sort((a, b) => a.date.localeCompare(b.date));
  const buyMonths = buys.map((r) => r.month);
  const big = lowest(buys, (r) => -r.amt);
  if (big) out.push({ key: 'biggest-purchase', label: 'Biggest single purchase', value: ils(big.amt), detail: `${big.merchant} · ${dayLabel(big.date)}`, month: big.month, name: big.merchant, from: buyMonths });

  const visits = new Map<string, { merchant: string; month: string; count: number }>();
  for (const r of buys) {
    const k = r.month + '\u0000' + r.merchant;
    visits.set(k, { merchant: r.merchant, month: r.month, count: (visits.get(k)?.count ?? 0) + 1 });
  }
  const most = lowest([...visits.values()].sort((a, b) => a.month.localeCompare(b.month)), (v) => -v.count);
  if (most) out.push({ key: 'most-visits', label: 'Most visits to one place', value: `${most.count} visits`, detail: `${most.merchant} · ${monthLabel(most.month)}`, month: most.month, name: most.merchant, from: buyMonths });

  const months = [...new Set(rows.map((r) => r.month))].sort();
  const streak = lowest(months.map((m) => ({ month: m, s: calendar(prepMonth(tx, rules, m)).longestNoSpend })), (x) => -x.s.length);
  if (streak && streak.s.length) {
    out.push({ key: 'longest-no-spend', label: 'Longest no-spend streak', value: `${streak.s.length} days`, detail: dayRange(streak.s.from!, streak.s.to!, today.getUTCFullYear()), month: streak.month, from: months });
  }

  monthRecord('cheapest-groceries', 'Cheapest groceries month', categoryIn(GROCERIES), 'low', hasCategory(GROCERIES));
  monthRecord('lowest-eating-out', 'Lowest eating-out month', categoryIn(EATING_OUT), 'low', hasCategory(EATING_OUT));

  // New = set in the selected month AND it beat something from an earlier month (never in a first month).
  return out.map(({ from, ...r }) => ({ ...r, isNew: months.length >= 2 && r.month === month && from.some((m) => m < r.month) }));
}
