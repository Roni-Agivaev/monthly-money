import type { Group, MerchantRules, Transaction } from '../types';
import { daysInMonth, isCompleteDay, posted, prepMonth, purchases, round2, round4, sumAmt, sumBy, toRows, type MonthData, type Row } from './prep';

export { isCompleteDay };

export interface MonthTotalRow { month: string; total: number; byGroup: Record<Group, number>; complete: boolean }

export interface Typical {
  median: number; medianNoOneOffs: number; min: number; max: number; months: number;
  thisMonth: number; vsMedian: number; vsMedianPct: number; oneOffThreshold: number;
}

export interface PacePoint { day: number; value: number }
export interface Pace {
  thisMonth: PacePoint[]; lastMonth: PacePoint[] | null; typical: PacePoint[] | null; lastDay: number; daysInMonth: number;
  atDay: { day: number; thisMonth: number; lastMonth: number | null; typical: number | null };
}

export interface Mover { category: string; group: Group; now: number; usual: number; delta: number; deltaPct: number | null }

export interface VB {
  visitsNow: number; visitsPrev: number; avgNow: number; avgPrev: number; fromVisits: number; fromBasket: number; delta: number;
}

const GROUPS: Group[] = ['Optional', 'Recurring', 'Essentials'];

const dayOf = (date: string): number => Number(date.slice(8, 10));

const lastPostedDay = (rows: Row[]): number => Math.max(0, ...posted(rows).map((r) => dayOf(r.date)));

/** `month` shifted by `k` calendar months. */
export function addMonths(month: string, k: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Linear-interpolated quantile of unsorted values (0 when empty). */
export function quantile(values: number[], q: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const h = (s.length - 1) * q;
  const lo = Math.floor(h);
  return lo + 1 < s.length ? s[lo] + (h - lo) * (s[lo + 1] - s[lo]) : s[lo];
}

export const median = (values: number[]): number => round2(quantile(values, 0.5));

const byMonth = (rows: Row[]): Map<string, Row[]> => {
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(r.month, [...(m.get(r.month) ?? []), r]);
  return new Map([...m].sort(([a], [b]) => a.localeCompare(b)));
};

export function monthTotals(tx: Transaction[], rules: MerchantRules): MonthTotalRow[] {
  const months = byMonth(toRows(tx, rules));
  const latest = [...months.keys()].at(-1);
  return [...months].map(([month, rows]) => {
    const p = posted(rows);
    const byGroup = Object.fromEntries(GROUPS.map((g) => [g, sumAmt(p.filter((r) => r.group === g))])) as Record<Group, number>;
    const complete = month !== latest || isCompleteDay(month, lastPostedDay(rows));
    return { month, total: sumAmt(p), byGroup, complete };
  });
}

export const lastDataDay = (md: MonthData): number => lastPostedDay(md.rows);

/** Cumulative posted totals for days 1..days. */
function cumulative(rows: Row[], month: string, days: number): PacePoint[] {
  const perDay = new Array<number>(days + 1).fill(0);
  for (const r of posted(rows)) if (r.month === month && dayOf(r.date) <= days) perDay[dayOf(r.date)] += r.amt;
  let run = 0;
  return Array.from({ length: days }, (_, i) => ({ day: i + 1, value: round2((run += perDay[i + 1])) }));
}

const valueAt = (points: PacePoint[], day: number): number =>
  day <= 0 || !points.length ? 0 : points[Math.min(day, points.length) - 1].value;

export function pace(tx: Transaction[], rules: MerchantRules, month: string): Pace {
  const months = byMonth(toRows(tx, rules));
  const rows = months.get(month) ?? [];
  const dim = daysInMonth(month);
  const isLatest = month === [...months.keys()].at(-1);
  const lastDay = isLatest ? lastPostedDay(rows) : dim;
  const thisMonth = cumulative(rows, month, lastDay);

  const prev = addMonths(month, -1); // previous calendar month: null when it is not saved (gap)
  const lastMonth = months.has(prev) ? cumulative(months.get(prev)!, prev, daysInMonth(prev)) : null;

  const others = monthTotals(tx, rules).filter((m) => m.complete && m.month !== month).map((m) => m.month);
  let typical: PacePoint[] | null = null;
  if (others.length >= 2) {
    const curves = others.map((m) => cumulative(months.get(m)!, m, daysInMonth(m)));
    const maxDays = Math.max(...curves.map((c) => c.length));
    typical = Array.from({ length: maxDays }, (_, i) => ({ day: i + 1, value: median(curves.map((c) => valueAt(c, i + 1))) }));
  }

  return {
    thisMonth, lastMonth, typical, lastDay, daysInMonth: dim,
    atDay: {
      day: lastDay,
      thisMonth: valueAt(thisMonth, lastDay),
      lastMonth: lastMonth ? valueAt(lastMonth, lastDay) : null,
      typical: typical ? valueAt(typical, lastDay) : null,
    },
  };
}

export function typical(tx: Transaction[], rules: MerchantRules, month: string): Typical | null {
  const totals = monthTotals(tx, rules);
  const others = totals.filter((m) => m.complete && m.month !== month);
  if (others.length < 2) return null;

  const rows = toRows(tx, rules);
  const oneOffThreshold = round2(Math.max(1000, quantile(purchases(rows).map((r) => r.amt), 0.95)));
  const oneOffs = (m: string) => sumAmt(purchases(rows).filter((r) => r.month === m && r.amt >= oneOffThreshold));

  const values = others.map((m) => m.total);
  const med = median(values);
  const current = totals.find((m) => m.month === month);
  const thisMonth = current?.total ?? 0;
  const reference = current && !current.complete ? (pace(tx, rules, month).atDay.typical ?? med) : med;
  const vsMedian = round2(thisMonth - reference);

  return {
    median: med,
    medianNoOneOffs: median(others.map((m) => round2(m.total - oneOffs(m.month)))),
    min: Math.min(...values),
    max: Math.max(...values),
    months: others.length,
    thisMonth,
    vsMedian,
    vsMedianPct: reference ? round4(vsMedian / reference) : 0,
    oneOffThreshold,
  };
}

const groupFor = (rows: Row[], category: string): Group => {
  const groups = new Set(rows.filter((r) => r.category === category).map((r) => r.group));
  return groups.has('Optional') ? 'Optional' : ([...groups][0] ?? 'Optional');
};

export function topMovers(tx: Transaction[], rules: MerchantRules, month: string, n = 3): Mover[] {
  const earlier = monthTotals(tx, rules).filter((m) => m.complete && m.month < month).slice(-3).map((m) => m.month);
  if (!earlier.length) return [];
  const rows = posted(toRows(tx, rules)).filter((r) => r.month === month || earlier.includes(r.month));
  // A partial latest month is compared with earlier months only up to the same day of the month.
  const fresh = freshness(prepMonth(tx, rules, month));
  const cutoff = (m: string) => (fresh.partial && fresh.lastDay > 0 ? Math.min(fresh.lastDay, daysInMonth(m)) : 31);
  const totalIn = (m: string, category: string, upTo = 31) =>
    sumAmt(rows.filter((r) => r.month === m && r.category === category && dayOf(r.date) <= upTo));

  return [...new Set(rows.map((r) => r.category))]
    .map((category): Mover => {
      const now = totalIn(month, category);
      const usual = round2(earlier.reduce((s, m) => s + totalIn(m, category, cutoff(m)), 0) / earlier.length);
      const delta = round2(now - usual);
      return { category, group: groupFor(rows, category), now, usual, delta, deltaPct: usual ? round4(delta / usual) : null };
    })
    .filter((m) => Math.abs(m.delta) >= 50)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, n);
}

/** Posted total per category for every saved month, largest categories first. */
export function categoryTrends(tx: Transaction[], rules: MerchantRules): Map<string, { month: string; total: number }[]> {
  const rows = toRows(tx, rules);
  const months = [...new Set(rows.map((r) => r.month))].sort();
  const p = posted(rows);
  return new Map(sumBy(p, (r) => r.category).map(([category]) => [
    category,
    months.map((month) => ({ month, total: sumAmt(p.filter((r) => r.month === month && r.category === category)) })),
  ]));
}

/**
 * The previous saved month's rows as a baseline. While the selected month is partial it is cut at the same
 * day of the month (the cutoff topMovers uses), so 10 days are not compared with a whole month.
 */
export function sameDayPrev(md: MonthData): Row[] {
  const fresh = freshness(md);
  if (!md.prevMonth || !fresh.partial || fresh.lastDay <= 0) return md.prev;
  const cutoff = Math.min(fresh.lastDay, daysInMonth(md.prevMonth));
  return md.prev.filter((r) => dayOf(r.date) <= cutoff);
}

export function visitsVsBasket(md: MonthData, category: string): VB | null {
  if (!md.prevMonth) return null; // "previous" = the previous saved month, even across a gap
  const now = purchases(md.rows).filter((r) => r.category === category);
  const prev = purchases(sameDayPrev(md)).filter((r) => r.category === category);
  if (!prev.length) return null;
  const sumNow = sumAmt(now);
  const sumPrev = sumAmt(prev);
  const avgNow = now.length ? sumNow / now.length : 0;
  const avgPrev = sumPrev / prev.length;
  const delta = round2(sumNow - sumPrev);
  const fromVisits = round2((now.length - prev.length) * avgPrev);
  return {
    visitsNow: now.length,
    visitsPrev: prev.length,
    avgNow: round2(avgNow),
    avgPrev: round2(avgPrev),
    fromVisits,
    fromBasket: round2(delta - fromVisits),
    delta,
  };
}

export function basketMovers(md: MonthData, n = 3): (VB & { category: string })[] {
  const categories = [...new Set(purchases([...md.rows, ...md.prev]).map((r) => r.category))];
  return categories
    .flatMap((category) => {
      const vb = visitsVsBasket(md, category);
      return vb && Math.abs(vb.delta) >= 50 ? [{ category, ...vb }] : [];
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, n);
}

export function freshness(md: MonthData): { from: string | null; to: string | null; lastDay: number; partial: boolean } {
  const dates = posted(md.rows).map((r) => r.date).sort();
  const lastDay = lastDataDay(md);
  const isLatest = md.month !== null && md.month === md.months.at(-1);
  return {
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    lastDay,
    partial: md.month !== null && isLatest && !isCompleteDay(md.month, lastDay),
  };
}
