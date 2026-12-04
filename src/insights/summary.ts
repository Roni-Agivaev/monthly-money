import { daysInMonth, posted, purchases, round2, round4, sumAmt, sumBy, type MonthData } from './prep';
import { freshness } from './stats';

export interface PendingItem { merchant: string; amount: number; currency: string }

export interface Summary {
  month: string;
  total: number;
  purchases: number;
  days: number;
  partial: boolean;
  avgPerDay: number;
  refunds: number;
  pending: PendingItem[];
  topCategory: string | null;
  topCategoryWho: string[];
  optionalTotal: number;
  optionalShare: number;
  recurringMonth: number;
  recurringYear: number;
  prevMonth: string | null;
  prevTotal: number | null;
  delta: number | null;
  deltaPct: number | null;
}

export function summary(md: MonthData): Summary | null {
  if (!md.month) return null;
  const p = posted(md.rows);
  const total = sumAmt(p);
  const monthDays = daysInMonth(md.month);
  // Same definition of "partial" as freshness(): posted rows only, so a pending row does not stretch the month.
  const fresh = freshness(md);
  const days = fresh.partial ? fresh.lastDay : monthDays;

  const cats = sumBy(p, (r) => r.category);
  const topCategory = cats.length ? cats[0][0] : null;
  const topCategoryWho = topCategory
    ? sumBy(p.filter((r) => r.category === topCategory), (r) => r.merchant).slice(0, 2).map(([m]) => m)
    : [];

  const optionalTotal = sumAmt(p.filter((r) => r.group === 'Optional'));
  const recurringMonth = sumAmt(purchases(md.rows).filter((r) => r.subscription));
  const prevTotal = md.prevMonth ? sumAmt(posted(md.prev)) : null;

  return {
    month: md.month,
    total,
    purchases: purchases(md.rows).length,
    days,
    partial: days < monthDays,
    avgPerDay: days ? round2(total / days) : 0,
    refunds: Math.abs(sumAmt(p.filter((r) => r.status === 'refund'))),
    pending: md.rows.filter((r) => r.status === 'pending')
      .map((r) => ({ merchant: r.merchant, amount: r.original_amount, currency: r.original_currency })),
    topCategory,
    topCategoryWho,
    optionalTotal,
    optionalShare: total ? round4(optionalTotal / total) : 0,
    recurringMonth,
    recurringYear: round2(recurringMonth * 12),
    prevMonth: md.prevMonth,
    prevTotal,
    delta: prevTotal === null ? null : round2(total - prevTotal),
    deltaPct: prevTotal ? round4((total - prevTotal) / prevTotal) : null,
  };
}
