import type { MerchantRules, Transaction } from '../types';
import { daysInMonth, posted, purchases, round2, round4, sumAmt, sumBy, toRows, type MonthData, type Row } from './prep';
import { isInstallment } from './recurring';
import { freshness, monthTotals } from './stats';

/** Purchases at or above this are one-offs, not part of a weekly rhythm. */
export const BIG_ONE_OFF = 1000;

export interface Habit { merchant: string; visits: number; total: number; avg: number; yearly: number; saving: number; per: 'week' | 'month' }
export interface Small { count: number; total: number; share: number; top: { merchant: string; total: number; count: number }[] }
export interface WeekdayRow { weekday: number; total: number; days: number; avg: number }
export interface WeekBucket { label: string; perDay: number }

/** Optional-group places visited 3+ times this month, as yearly costs with a "one visit fewer" saving. */
export function habits(md: MonthData, n = 4): Habit[] {
  const by = new Map<string, Row[]>();
  for (const r of purchases(md.rows)) if (r.group === 'Optional' && !isInstallment(r)) by.set(r.merchant, [...(by.get(r.merchant) ?? []), r]);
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

export const weekdayOf = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** Everyday purchases per weekday (0 = Sunday), averaged over that weekday's days so far this month; one-offs and installments left out. */
export function weekdays(md: MonthData): { days: WeekdayRow[]; busiest: WeekdayRow | null } {
  const rows: WeekdayRow[] = Array.from({ length: 7 }, (_, weekday) => ({ weekday, total: 0, days: 0, avg: 0 }));
  if (!md.month) return { days: rows, busiest: null };
  const fr = freshness(md);
  const end = fr.partial ? fr.lastDay : daysInMonth(md.month);
  for (let d = 1; d <= end; d++) rows[weekdayOf(`${md.month}-${String(d).padStart(2, '0')}`)].days++;
  const everyday = purchases(md.rows).filter((r) => r.amt < BIG_ONE_OFF && !isInstallment(r));
  for (const r of everyday) if (Number(r.date.slice(8)) <= end) rows[weekdayOf(r.date)].total += r.amt;
  for (const r of rows) { r.total = round2(r.total); r.avg = r.days ? round2(r.total / r.days) : 0; }
  const busiest = rows.reduce<WeekdayRow | null>((b, r) => (r.total > 0 && (!b || r.avg > b.avg) ? r : b), null);
  return { days: rows, busiest };
}

const BUCKETS: [string, number, number][] = [['1–7', 1, 7], ['8–14', 8, 14], ['15–21', 15, 21], ['22+', 22, 31]];

/** Purchases per day in each week of the month, pooled over complete months; null with fewer than 3. */
export function weekOfMonth(tx: Transaction[], rules: MerchantRules): WeekBucket[] | null {
  const done = monthTotals(tx, rules).filter((m) => m.complete).map((m) => m.month);
  if (done.length < 3) return null;
  const rows = purchases(toRows(tx, rules)).filter((r) => done.includes(r.month));
  return BUCKETS.map(([label, from, to]) => {
    const days = done.reduce((s, m) => s + Math.max(0, Math.min(to, daysInMonth(m)) - from + 1), 0);
    const total = sumAmt(rows.filter((r) => { const d = Number(r.date.slice(8)); return d >= from && d <= to; }));
    return { label, perDay: days ? round2(total / days) : 0 };
  });
}
