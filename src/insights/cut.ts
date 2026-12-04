import { dayLabel, ils } from '../lib/format';
import { purchases, round2, sumAmt, sumBy, type MonthData } from './prep';

export interface CutItem {
  key: string;
  kind: 'Big one-off' | 'Habit' | 'Recurring';
  label: string;
  total: number;
  detail: string;
}

export interface SubRow {
  merchant: string;
  state: 'active' | 'pending' | 'cancelled';
  amount: number | null;
  original: string | null;
}

const EATING_OUT = 'Restaurants & cafés';

export function cut(md: MonthData): CutItem[] {
  const buys = purchases(md.rows);
  const opt = buys.filter((r) => r.group === 'Optional');
  const out: CutItem[] = [];

  for (const r of opt) {
    if (r.amt >= 150 && r.category !== EATING_OUT) {
      out.push({ key: 'one-' + r.id, kind: 'Big one-off', label: r.merchant, total: r.amt, detail: `${r.category} · ${dayLabel(r.date)}` });
    }
  }

  const eat = opt.filter((r) => r.category === EATING_OUT);
  if (eat.length) {
    const big = eat.reduce((b, r) => (r.amt > b.amt ? r : b));
    out.push({ key: 'eating-out', kind: 'Habit', label: 'Eating out', total: sumAmt(eat), detail: `${eat.length} times · biggest: ${big.merchant} ${ils(big.amt)}` });
  }

  const other = opt.filter((r) => r.category !== EATING_OUT);
  for (const [merchant, total] of sumBy(other, (r) => r.merchant)) {
    const visits = other.filter((r) => r.merchant === merchant).length;
    if (visits >= 2 && total >= 50) {
      out.push({ key: 'habit-' + merchant, kind: 'Habit', label: merchant, total, detail: `${visits} visits, ${ils(total / visits)} each on average` });
    }
  }

  const subscriptions = sumBy(buys.filter((r) => r.subscription), (r) => r.merchant);
  if (subscriptions.length) {
    out.push({
      key: 'subscriptions', kind: 'Recurring', label: 'Subscriptions to review',
      total: round2(subscriptions.reduce((s, [, v]) => s + v, 0)),
      detail: subscriptions.slice(0, 3).map(([m, v]) => `${m} ${ils(v)}`).join(' · ') + ' a month',
    });
  }

  return out.sort((a, b) => b.total - a.total).slice(0, 6);
}

const ORDER = { active: 0, pending: 1, cancelled: 2 } as const;

export function subs(md: MonthData): SubRow[] {
  const merchants = [...new Set(md.rows.filter((r) => r.subscription).map((r) => r.merchant))];
  return merchants
    .map((merchant): SubRow => {
      const v = md.rows.filter((r) => r.subscription && r.merchant === merchant);
      const live = v.filter((r) => r.status === 'charged' && !r.paired);
      const pend = v.filter((r) => r.status === 'pending');
      return {
        merchant,
        state: live.length ? 'active' : pend.length ? 'pending' : 'cancelled',
        amount: live.length ? sumAmt(live) : null,
        original: pend.length ? pend.map((r) => `${r.original_currency}${r.original_amount}`).join(' + ') : null,
      };
    })
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || (b.amount ?? 0) - (a.amount ?? 0));
}
