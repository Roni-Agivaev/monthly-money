import * as d3 from 'd3';
import type { Transaction } from '../types';

const r2 = (v: number) => Math.round(v * 100) / 100;
const posted = (t: Transaction) => t.status !== 'pending';
const fMon = d3.utcFormat('%b');
const fMonYear = d3.utcFormat('%b %Y');
const fDay = d3.utcFormat('%-d %b');
const at = (iso: string) => new Date(iso.length === 7 ? `${iso}-01T00:00:00Z` : `${iso}T00:00:00Z`);

export interface MerchantStats { visits: number; total: number; average: number; since: string }

/** One business across all saved data: charges, net ₪ (refunds subtracted), average per charge, first month. Null if nothing posted. */
export function merchantStats(tx: Transaction[], merchant: string): MerchantStats | null {
  const rows = tx.filter((t) => t.merchant === merchant && posted(t));
  const visits = rows.filter((t) => t.status === 'charged').length;
  if (!visits) return null;
  const total = r2(rows.reduce((s, t) => s + (t.amount_ils ?? 0), 0));
  return { visits, total, average: r2(total / visits), since: rows.reduce((m, t) => (t.month < m ? t.month : m), rows[0].month) };
}

/** Posted ₪ for one business in one month: what a subscription toggle moves in or out of "recurring". */
export function merchantMonthAmount(tx: Transaction[], merchant: string, month: string): number {
  return r2(tx.filter((t) => t.merchant === merchant && t.month === month && posted(t)).reduce((s, t) => s + (t.amount_ils ?? 0), 0));
}

const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/** "4 months (Aug–Nov 2026) · 312 transactions · newest 28 Nov" */
export function dataSummary(tx: Transaction[]): string {
  if (!tx.length) return 'Nothing saved yet.';
  const months = [...new Set(tx.map((t) => t.month))].sort();
  const first = months[0], last = months[months.length - 1];
  const span = first === last ? fMonYear(at(first))
    : first.slice(0, 4) === last.slice(0, 4) ? `${fMon(at(first))}–${fMonYear(at(last))}`
      : `${fMonYear(at(first))}–${fMonYear(at(last))}`;
  const newest = tx.reduce((m, t) => (t.date > m ? t.date : m), tx[0].date);
  return `${plural(months.length, 'month')} (${span}) · ${plural(tx.length, 'transaction')} · newest ${fDay(at(newest))}`;
}
