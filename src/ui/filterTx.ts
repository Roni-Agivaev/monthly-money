import type { Transaction } from '../types';
import type { MonthData } from '../insights/prep';
import { pendingEstimate } from '../insights/recurring';

export interface TxFilter {
  month: string | null;
  category: string | null;
  card: string | null;
  day: string | null;
  merchant: string | null;
  maxAmount: number | null;
  weekday: number | null; // 0 = Sunday
  query: string;
  sort: 'date' | 'amount';
}

const size = (t: Transaction) => Math.abs(t.amount_ils ?? t.original_amount);

export function filterTransactions(tx: Transaction[], f: TxFilter): Transaction[] {
  const q = f.query.trim().toLowerCase();
  return tx
    .filter((t) => (!f.month || t.month === f.month)
      && (!f.category || t.category === f.category)
      && (!f.card || t.card === f.card)
      && (!f.day || t.date === f.day)
      && (!f.merchant || t.merchant === f.merchant)
      && (f.maxAmount === null || (t.status === 'charged' && t.amount_ils !== null && t.amount_ils > 0 && t.amount_ils < f.maxAmount))
      && (f.weekday === null || new Date(`${t.date}T00:00:00Z`).getUTCDay() === f.weekday)
      && (!q || t.merchant.toLowerCase().includes(q)))
    .sort((a, b) => (f.sort === 'amount' ? size(b) - size(a) : b.date.localeCompare(a.date)) || a.id.localeCompare(b.id));
}

/** Sorted unique options, always including the active value so a select never reads "All" while filtered. */
export function pickerValues(values: string[], active: string | null): string[] {
  const set = new Set(values);
  if (active) set.add(active);
  return [...set].sort();
}

export interface DayGroup { date: string; total: number; rows: Transaction[] }

/** Consecutive rows that share a date (rows already newest first); total is the posted ₪ of that day. */
export function groupByDay(rows: Transaction[]): DayGroup[] {
  const out: DayGroup[] = [];
  for (const t of rows) {
    let g = out[out.length - 1];
    if (!g || g.date !== t.date) out.push(g = { date: t.date, total: 0, rows: [] });
    g.rows.push(t);
    if (t.status !== 'pending') g.total = Math.round((g.total + (t.amount_ils ?? 0)) * 100) / 100;
  }
  return out;
}

/** Pending row id → ₪ estimate, for the pending rows of the month that have a known rate. */
export function pendingIls(tx: Transaction[], md: MonthData): Map<string, number> {
  const pending = md.rows.filter((r) => r.status === 'pending');
  const est = pendingEstimate(tx, md).items; // same order as the month's pending rows
  const out = new Map<string, number>();
  pending.forEach((r, i) => { const v = est[i]?.ils; if (v !== null && v !== undefined) out.set(r.id, v); });
  return out;
}
