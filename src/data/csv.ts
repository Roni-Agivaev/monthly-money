import type { Transaction } from '../types';

const COLS = [
  'date', 'merchant', 'category', 'card', 'amount_ils', 'original_amount',
  'original_currency', 'status', 'tx_type', 'billing_date', 'notes',
] as const satisfies readonly (keyof Transaction)[];

const esc = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** UTF-8 BOM so Excel shows Hebrew correctly. */
export function toCsv(tx: Transaction[]): string {
  return '﻿' + [COLS.join(','), ...tx.map((t) => COLS.map((c) => esc(t[c])).join(','))].join('\n');
}
