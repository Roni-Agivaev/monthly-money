import { groupOf, isSubscription } from '../domain/classify';
import type { Group, MerchantRules, Transaction } from '../types';

export interface Row extends Transaction {
  amt: number;
  subscription: boolean;
  group: Group;
  paired: boolean;
}

export interface MonthData {
  months: string[];
  month: string | null;
  prevMonth: string | null;
  rows: Row[];
  prev: Row[];
}

export const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Ratios (percentages as fractions) keep 4 decimals. */
export const round4 = (v: number): number => Math.round(v * 10000) / 10000;

export const sumAmt = (rows: Row[]): number => round2(rows.reduce((s, r) => s + r.amt, 0));

/** Totals by key, largest first; ties keep first-seen order. */
export function sumBy(rows: Row[], key: (r: Row) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + r.amt);
  return [...m].map(([k, v]): [string, number] => [k, round2(v)]).sort((a, b) => b[1] - a[1]);
}

export const posted = (rows: Row[]): Row[] => rows.filter((r) => r.status !== 'pending');
export const purchases = (rows: Row[]): Row[] => rows.filter((r) => r.status === 'charged' && !r.paired);

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The latest saved month counts as complete once data reaches within 3 days of its end. */
export const isCompleteDay = (month: string, lastDay: number): boolean => lastDay >= daysInMonth(month) - 3;

export function toRows(tx: Transaction[], rules: MerchantRules): Row[] {
  const rows: Row[] = tx.map((t) => {
    const subscription = isSubscription(t, rules);
    return { ...t, amt: t.amount_ils ?? 0, subscription, group: groupOf(t.category, subscription), paired: false };
  });
  for (const refund of rows.filter((r) => r.status === 'refund')) {
    const charge = rows.find((r) => r.status === 'charged' && !r.paired && r.merchant === refund.merchant
      && Math.abs(r.amt + refund.amt) < 0.005);
    if (charge) { charge.paired = true; refund.paired = true; }
  }
  return rows;
}

const latestMonth = (tx: Transaction[]): string | null =>
  tx.reduce<string | null>((max, t) => (max === null || t.month > max ? t.month : max), null);

/** The latest month with at least one posted (non-pending) row; else the latest month of any row. */
export function defaultMonth(tx: Transaction[]): string | null {
  return latestMonth(tx.filter((t) => t.status !== 'pending')) ?? latestMonth(tx);
}

export function prepMonth(tx: Transaction[], rules: MerchantRules, wanted?: string | null): MonthData {
  const all = toRows(tx, rules);
  const months = [...new Set(all.map((r) => r.month))].sort();
  const month = wanted && months.includes(wanted) ? wanted : defaultMonth(tx);
  const i = month ? months.indexOf(month) : -1;
  const prevMonth = i > 0 ? months[i - 1] : null;
  return {
    months,
    month,
    prevMonth,
    rows: all.filter((r) => r.month === month),
    prev: prevMonth ? all.filter((r) => r.month === prevMonth) : [],
  };
}
