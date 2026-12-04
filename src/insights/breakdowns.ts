import type { Group, Transaction } from '../types';
import { daysInMonth, posted, round2, sumAmt, sumBy, type MonthData, type Row } from './prep';
import { sameDayPrev } from './stats';

export interface SplitRow { group: Group; total: number; share: number }
export interface CategoryRow {
  category: string; total: number; share: number; count: number; group: Group;
  who: [string, number][]; prevTotal: number | null; delta: number | null;
}
export interface DayRow {
  date: string; total: number; cumulative: number; count: number;
  biggest: { merchant: string; amount: number } | null;
}
export interface MonthTotal { month: string; total: number }
export interface CardTotal { card: string; total: number }

const share = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 1000 : 0);

export function split(md: MonthData): SplitRow[] {
  const p = posted(md.rows);
  const total = sumAmt(p);
  return (['Optional', 'Recurring', 'Essentials'] as Group[]).map((group) => {
    const t = sumAmt(p.filter((r) => r.group === group));
    return { group, total: t, share: share(t, total) };
  });
}

export function byCategory(md: MonthData): CategoryRow[] {
  const p = posted(md.rows);
  const total = sumAmt(p);
  const prevBy = new Map(sumBy(posted(sameDayPrev(md)), (r) => r.category));
  return sumBy(p, (r) => r.category)
    .filter(([, t]) => t > 0)
    .map(([category, t]) => {
      const rows = p.filter((r) => r.category === category);
      const groups = new Set(rows.map((r) => r.group));
      const prevTotal = md.prevMonth ? (prevBy.get(category) ?? 0) : null;
      return {
        category,
        total: t,
        share: share(t, total),
        count: rows.filter((r) => r.status === 'charged' && !r.paired).length,
        group: groups.has('Optional') ? 'Optional' : [...groups][0],
        who: sumBy(rows, (r) => r.merchant).filter(([, v]) => v > 0).slice(0, 3),
        prevTotal,
        delta: prevTotal === null ? null : round2(t - prevTotal),
      };
    });
}

export function daily(md: MonthData): DayRow[] {
  if (!md.month) return [];
  const p = posted(md.rows);
  const out: DayRow[] = [];
  let cumulative = 0;
  for (let d = 1; d <= daysInMonth(md.month); d++) {
    const date = `${md.month}-${String(d).padStart(2, '0')}`;
    const v = p.filter((r) => r.date === date);
    const total = sumAmt(v);
    cumulative = round2(cumulative + total);
    const big = v.reduce<Row | null>((b, r) => (!b || r.amt > b.amt ? r : b), null);
    out.push({
      date, total, cumulative, count: v.length,
      biggest: big && big.amt > 0 ? { merchant: big.merchant, amount: big.amt } : null,
    });
  }
  return out;
}

export function monthly(tx: Transaction[]): MonthTotal[] {
  const m = new Map<string, number>();
  for (const t of tx) if (t.status !== 'pending') m.set(t.month, (m.get(t.month) ?? 0) + (t.amount_ils ?? 0));
  return [...m].map(([month, total]) => ({ month, total: round2(total) })).sort((a, b) => a.month.localeCompare(b.month));
}

export function cards(md: MonthData): CardTotal[] {
  return sumBy(posted(md.rows), (r) => r.card).map(([card, total]) => ({ card, total }));
}
