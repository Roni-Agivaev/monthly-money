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
      // The first saved month has no history, so nothing in it is "new".
      const state: RecurringItem['state'] = charged.length ? (seenBefore || i === 0 ? 'active' : 'new')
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

function parsePayment(t: Pick<Transaction, 'notes' | 'tx_type'>): [number, number] | null {
  const text = [t.notes ?? '', t.tx_type].join(' ');
  const m = PAYMENT_HE.exec(text) ?? (t.tx_type.trim() === INSTALLMENTS ? PAYMENT_SLASH.exec(text) : null);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** An installment payment: "payment N of M" in the notes or type, or the installments purchase type. */
export const isInstallment = (t: Pick<Transaction, 'notes' | 'tx_type'>): boolean =>
  t.tx_type.trim() === INSTALLMENTS || parsePayment(t) !== null;

type Plan = { t: Transaction; no: number; of: number };

/** The latest charged row of each installment plan in `month`, keyed by merchant and plan length. */
function plansIn(tx: Transaction[], month: string): Map<string, Plan> {
  const latest = new Map<string, Plan>();
  for (const t of tx) {
    if (t.month !== month || t.status !== 'charged') continue;
    const p = parsePayment(t);
    if (!p) continue;
    const key = t.merchant + '\u0000' + p[1];
    const cur = latest.get(key);
    if (!cur || t.date > cur.t.date) latest.set(key, { t, no: p[0], of: p[1] });
  }
  return latest;
}

/**
 * Installment plans charged in `month`, largest amount still owed first. While the latest month is still
 * partial, a plan whose payment has not posted yet comes from the previous saved month's row instead.
 */
export function installments(tx: Transaction[], month: string): Installment[] {
  const plans = [...plansIn(tx, month).values()].map((p) => ({ ...p, month }));
  const months = [...new Set(tx.map((t) => t.month))].sort();
  const i = months.indexOf(month);
  if (i > 0 && freshness(prepMonth(tx, new Map(), month)).partial) {
    const now = plansIn(tx, month);
    for (const [key, p] of plansIn(tx, months[i - 1])) if (!now.has(key)) plans.push({ ...p, month: months[i - 1] });
  }
  return plans
    .map(({ t, no, of, month: m }): Installment => {
      const amount = t.amount_ils ?? 0;
      const remaining = of - no;
      return { merchant: t.merchant, paymentNo: no, of, amount, remaining, owed: round2(remaining * amount), endsMonth: addMonths(m, remaining) };
    })
    .filter((x) => x.remaining > 0)
    .sort((a, b) => b.owed - a.owed);
}

/** Installment payments still due in each of the 12 months after the list's month. */
export function installmentsAhead(list: Installment[]): { month: string; total: number }[] {
  if (!list.length) return [];
  const base = list.map((x) => addMonths(x.endsMonth, -x.remaining)).sort().at(-1)!;
  return Array.from({ length: 12 }, (_, i) => {
    const month = addMonths(base, i + 1);
    return { month, total: round2(list.filter((x) => x.endsMonth >= month).reduce((s, x) => s + x.amount, 0)) };
  });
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
