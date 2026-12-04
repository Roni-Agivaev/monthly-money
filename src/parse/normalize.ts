import * as XLSX from 'xlsx';
import { translateCategory } from '../domain/categories';
import type { Status, Transaction } from '../types';
import type { RawRow } from './readWorkbook';

const H = {
  date: 'תאריך עסקה',
  merchant: 'שם בית העסק',
  category: 'קטגוריה',
  card: '4 ספרות אחרונות של כרטיס האשראי',
  type: 'סוג עסקה',
  ils: 'סכום חיוב',
  orig: 'סכום עסקה מקורי',
  currency: 'מטבע עסקה מקורי',
  billing: 'תאריך חיוב',
  notes: 'הערות',
} as const;

export interface NormalizeResult {
  transactions: Transaction[];
  unknownCategories: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const clean = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim();

export function toIsoDate(v: unknown): string | null {
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : null;
  }
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(clean(v));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function normalize(rows: RawRow[]): NormalizeResult {
  const seen = new Map<string, number>();
  const unknown = new Set<string>();
  const transactions: Transaction[] = [];

  for (const row of rows) {
    const c = row.cells;
    const date = toIsoDate(c[H.date]);
    if (!date) continue;

    const ils = toNumber(c[H.ils]);
    const status: Status = row.pendingSheet || ils === null ? 'pending' : ils < 0 ? 'refund' : 'charged';
    const origAbs = Math.abs(toNumber(c[H.orig]) ?? ils ?? 0);
    const original_amount = status === 'refund' ? -origAbs : origAbs;

    const category_he = clean(c[H.category]);
    const english = category_he ? translateCategory(category_he) : 'Other';
    if (!english) unknown.add(category_he);

    const merchant = clean(c[H.merchant]);
    const card = clean(c[H.card]);
    const original_currency = clean(c[H.currency]) || '₪';

    const base = [date, merchant, original_amount.toFixed(2), original_currency, card].join('|');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);

    transactions.push({
      id: `${base}|${n}`,
      date,
      month: date.slice(0, 7),
      billing_date: toIsoDate(c[H.billing]),
      merchant,
      category: english ?? category_he,
      category_he,
      card,
      tx_type: clean(c[H.type]),
      amount_ils: status === 'pending' ? null : ils,
      original_amount,
      original_currency,
      status,
      notes: clean(c[H.notes]) || null,
    });
  }
  return { transactions, unknownCategories: [...unknown] };
}
