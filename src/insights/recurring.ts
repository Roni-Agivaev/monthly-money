import { recurringKind } from '../domain/classify';
import type { MerchantRules, Transaction } from '../types';
import { prepMonth, round2, sumAmt, toRows, type MonthData, type Row } from './prep';
import { addMonths, freshness } from './stats';

export interface RecurringItem {
  merchant: string; kind: 'Bill' | 'Subscription'; state: 'active' | 'new' | 'due' | 'pending' | 'stopped';
  amount: number | null; prevAmount: number | null; priceChange: number | null; yearly: number | null; original: string | null;
}

export interface Installment { merchant: string; paymentNo: number; of: number; amount: number; remaining: number; owed: number; endsMonth: string }

export interface PendingEstimate {
  items: { merchant: string; amount: number; currency: string; ils: number | null }[];
  totalIls: number | null;
}

const STATE_ORDER = { active: 0, new: 1, due: 2, pending: 3, stopped: 4 } as const;

const live = (rows: Row[]) => rows.filter((r) => r.status === 'charged' && !r.paired);

export function recurring(tx: Transaction[], rules: MerchantRules, month: string): RecurringItem[] {
  const subs = toRows(tx, rules).filter((r) => r.subscription);
  const months = [...new Set(tx.map((t) => t.month))].sort();
  const i = months.indexOf(month);
  const prevMonth = i > 0 ? months[i - 1] : null; // previous saved month, even across a gap
  // Not billed yet: the selected month is the latest and still partial.
  const partial = i >= 0 && freshness(prepMonth(tx, rules, month)).partial;
  const merchants = [...new Set(subs.filter((r) => r.month === month || r.month === prevMonth).map((r) => r.merchant))];

  return merchants
    .flatMap((merchant): RecurringItem[] => {
      const mine = subs.filter((r) => r.merchant === merchant);
      const now = mine.filter((r) => r.month === month);
      const charged = live(now);
      const pend = now.filter((r) => r.status === 'pending');
      const prevCharged = live(mine.filter((r) => r.month === prevMonth));
      if (!charged.length && !pend.length && !prevCharged.length) return [];
      const amount = charged.length ? sumAmt(charged) : null;
      const prevAmount = prevCharged.length ? sumAmt(prevCharged) : null;
      const diff = amount !== null && prevAmount !== null ? round2(amount - prevAmount) : 0;
      const seenBefore = live(mine.filter((r) => r.month < month)).length > 0;
      const latest = mine.reduce((l, r) => (r.date >= l.date ? r : l));
      const state: RecurringItem['state'] = charged.length ? (seenBefore ? 'active' : 'new')
        : pend.length ? 'pending'
        : now.length ? 'active' // only refunds, or a charge cancelled by its refund: not stopped, amount stays null
        : partial ? 'due' : 'stopped';
      return [{
        merchant,
        kind: recurringKind(latest.category),
        state,
        amount,
        prevAmount,
        priceChange: Math.abs(diff) >= 0.5 ? diff : null,
        yearly: amount === null ? null : round2(amount * 12),
        original: pend.length ? pend.map((r) => `${r.original_currency}${r.original_amount}`).join(' + ') : null,
      }];
    })
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || (b.amount ?? 0) - (a.amount ?? 0));
}

const PAYMENT_HE = /תשלום\s*(\d+)\s*מתוך\s*(\d+)/;
const PAYMENT_SLASH = /(\d+)\s*\/\s*(\d+)/;
const INSTALLMENTS = 'תשלומים';

function parsePayment(t: Transaction): [number, number] | null {
  const text = [t.notes ?? '', t.tx_type].join(' ');
  const m = PAYMENT_HE.exec(text) ?? (t.tx_type.trim() === INSTALLMENTS ? PAYMENT_SLASH.exec(text) : null);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Installment plans charged in `month`, largest amount still owed first. */
export function installments(tx: Transaction[], month: string): Installment[] {
  const latest = new Map<string, { t: Transaction; no: number; of: number }>();
  for (const t of tx) {
    if (t.month !== month || t.status !== 'charged') continue;
    const p = parsePayment(t);
    if (!p) continue;
    const key = t.merchant + '\u0000' + p[1];
    const cur = latest.get(key);
    if (!cur || t.date > cur.t.date) latest.set(key, { t, no: p[0], of: p[1] });
  }
  return [...latest.values()]
    .map(({ t, no, of }): Installment => {
      const amount = t.amount_ils ?? 0;
      const remaining = of - no;
      return { merchant: t.merchant, paymentNo: no, of, amount, remaining, owed: round2(remaining * amount), endsMonth: addMonths(month, remaining) };
    })
    .filter((x) => x.remaining > 0)
    .sort((a, b) => b.owed - a.owed);
}

/** Installment payments still due in each of the next 12 months. */
export function installmentsAhead(list: Installment[]): { month: string; total: number }[] {
  if (!list.length) return [];
  const base = addMonths(list[0].endsMonth, -list[0].remaining);
  return Array.from({ length: 12 }, (_, i) => ({
    month: addMonths(base, i + 1),
    total: round2(list.filter((x) => x.remaining >= i + 1).reduce((s, x) => s + x.amount, 0)),
  }));
}

/** Pending foreign charges converted at the rate of your latest posted row in that currency. */
export function pendingEstimate(tx: Transaction[], md: MonthData): PendingEstimate {
  const rate = new Map<string, { date: string; r: number }>();
  for (const t of tx) {
    if (t.status === 'pending' || t.amount_ils === null || !t.original_amount) continue;
    const cur = rate.get(t.original_currency);
    if (!cur || t.date > cur.date) rate.set(t.original_currency, { date: t.date, r: t.amount_ils / t.original_amount });
  }
  const items = md.rows.filter((r) => r.status === 'pending').map((r) => {
    const known = rate.get(r.original_currency);
    return { merchant: r.merchant, amount: r.original_amount, currency: r.original_currency, ils: known ? round2(r.original_amount * known.r) : null };
  });
  const known = items.filter((x) => x.ils !== null);
  return { items, totalIls: known.length ? round2(known.reduce((s, x) => s + x.ils!, 0)) : null };
}
