import { recurringKind } from '../domain/classify';
import { dayLabel } from '../lib/format';
import { purchases, round2, sumAmt, sumBy, type MonthData } from './prep';
import { isInstallment } from './recurring';

/** A piece of a detail line: plain text, a name the UI isolates in <bdi>, or a shekel amount. */
export type DetailPart = { text: string } | { name: string } | { amount: number };

export interface CutItem {
  key: string;
  kind: 'Big one-off' | 'Habit' | 'Subscriptions';
  label: string;
  total: number;
  detail: DetailPart[];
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
  // Installment payments are part of an older purchase, so they are neither one-offs nor habits.
  const opt = buys.filter((r) => r.group === 'Optional' && !isInstallment(r));
  const out: CutItem[] = [];

  for (const r of opt) {
    if (r.amt >= 150 && r.category !== EATING_OUT) {
      out.push({ key: 'one-' + r.id, kind: 'Big one-off', label: r.merchant, total: r.amt, detail: [{ name: r.category }, { text: ' · ' }, { text: dayLabel(r.date) }] });
    }
  }

  const eat = opt.filter((r) => r.category === EATING_OUT);
  if (eat.length) {
    const big = eat.reduce((b, r) => (r.amt > b.amt ? r : b));
    out.push({ key: 'eating-out', kind: 'Habit', label: 'Eating out', total: sumAmt(eat), detail: [{ text: `${eat.length} times · biggest: ` }, { name: big.merchant }, { text: ' ' }, { amount: big.amt }] });
  }

  const other = opt.filter((r) => r.category !== EATING_OUT);
  for (const [merchant, total] of sumBy(other, (r) => r.merchant)) {
    const visits = other.filter((r) => r.merchant === merchant).length;
    if (visits >= 2 && total >= 50) {
      out.push({ key: 'habit-' + merchant, kind: 'Habit', label: merchant, total, detail: [{ text: `${visits} visits, ` }, { amount: round2(total / visits) }, { text: ' each on average' }] });
    }
  }

  const subscriptions = sumBy(buys.filter((r) => r.subscription && recurringKind(r.category) === 'Subscription'), (r) => r.merchant);
  if (subscriptions.length) {
    const detail: DetailPart[] = subscriptions.slice(0, 3)
      .flatMap(([m, v], i): DetailPart[] => [...(i ? [{ text: ' · ' }] : []), { name: m }, { text: ' ' }, { amount: v }]);
    if (subscriptions.length > 3) detail.push({ text: ` · +${subscriptions.length - 3} more` });
    out.push({
      key: 'subscriptions', kind: 'Subscriptions', label: 'Your subscriptions',
      total: round2(subscriptions.reduce((s, [, v]) => s + v, 0)),
      detail,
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
