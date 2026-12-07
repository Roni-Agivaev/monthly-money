import { groupOf } from '../domain/classify';
import type { Group, MerchantRules, Transaction } from '../types';
import { defaultMonth, posted, purchases, round2, sumAmt, toRows, type MonthData, type Row } from './prep';
import { installments, isInstallment, recurring } from './recurring';
import { addMonths, median, monthTotals, quantile } from './stats';

export interface PlanPot { category: string; cap: number }
export interface PlanExtra { name: string; amount: number }
export interface PlanInput { pots: PlanPot[]; extras: PlanExtra[]; buffer: number }
export interface SavedPlan extends PlanInput { month: string; total: number }
export interface FixedLine { label: string; kind: 'Bill' | 'Subscription' | 'Installment'; amount: number; note: string | null }
export interface EverydayLine { category: string; group: Group; usual: number }
export interface PlannedLine extends EverydayLine { planned: number; pot: boolean }
export interface Forecast {
  month: string; latest: string; basedOn: string[];
  fixed: FixedLine[]; fixedTotal: number;
  everyday: EverydayLine[]; everydayTotal: number;
  buffer: number; usualMonth: number; oneOffThreshold: number;
}
export interface PlanReview { planned: number; spent: number; pots: { category: string; cap: number; spent: number }[]; extras: PlanExtra[] }

export const MAX_POTS = 4;
const BASE_MONTHS = 3;
const LIVE = new Set(['active', 'new', 'due', 'pending']);

const monthIndex = (m: string) => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo; };
const monthsBetween = (from: string, to: string) => monthIndex(to) - monthIndex(from);
const to50 = (v: number) => Math.round(v / 50) * 50;

/** Next month's likely cost from the data: fixed costs, usual everyday spending by category, and a one-off buffer. */
export function forecast(tx: Transaction[], rules: MerchantRules): Forecast | null {
  const latest = defaultMonth(tx);
  if (!latest) return null;
  const month = addMonths(latest, 1);

  const complete = monthTotals(tx, rules).filter((m) => m.complete && m.month <= latest).map((m) => m.month);
  const basedOn = complete.length ? complete.slice(-BASE_MONTHS) : [latest];

  const fixed: FixedLine[] = [
    ...recurring(tx, rules, latest)
      .filter((r) => LIVE.has(r.state) && (r.amount ?? r.prevAmount) !== null)
      .map((r): FixedLine => ({ label: r.merchant, kind: r.kind, amount: (r.amount ?? r.prevAmount)!, note: null })),
    ...installments(tx, latest)
      .filter((x) => x.endsMonth >= month)
      .map((x): FixedLine => ({ label: x.merchant, kind: 'Installment', amount: x.amount, note: `payment ${x.of - monthsBetween(month, x.endsMonth)} of ${x.of}` })),
  ].sort((a, b) => b.amount - a.amount);

  const rows = toRows(tx, rules);
  const all = purchases(rows);
  const oneOffThreshold = round2(Math.max(1000, quantile(all.map((r) => r.amt), 0.95)));
  const base = all.filter((r) => basedOn.includes(r.month) && !r.subscription && !isInstallment(r));
  const everydayRows = base.filter((r) => r.amt < oneOffThreshold);
  const oneOffs = base.filter((r) => r.amt >= oneOffThreshold);

  const perMonth = (list: Row[], category: string) =>
    basedOn.map((m) => sumAmt(list.filter((r) => r.month === m && r.category === category)));
  const everyday = [...new Set(everydayRows.map((r) => r.category))]
    .map((category): EverydayLine => ({ category, group: groupOf(category, false), usual: median(perMonth(everydayRows, category)) }))
    .filter((l) => l.usual > 0)
    .sort((a, b) => b.usual - a.usual || a.category.localeCompare(b.category));

  const totals = basedOn.map((m) => sumAmt(posted(rows).filter((r) => r.month === m)));
  return {
    month, latest, basedOn,
    fixed, fixedTotal: round2(fixed.reduce((s, l) => s + l.amount, 0)),
    everyday, everydayTotal: round2(everyday.reduce((s, l) => s + l.usual, 0)),
    buffer: to50(sumAmt(oneOffs) / basedOn.length),
    usualMonth: median(totals),
    oneOffThreshold,
  };
}

/** A pot's starting cap: 10% under usual, to the nearest ₪10. */
export const suggestCap = (usual: number): number => Math.round((usual * 0.9) / 10) * 10;

/** The plan's total, with each pot's cap standing in for that category's usual spend. */
export function planTotal(f: Forecast, plan: PlanInput): { total: number; everyday: PlannedLine[] } {
  const caps = new Map(plan.pots.map((p) => [p.category, p.cap]));
  const everyday: PlannedLine[] = f.everyday.map((l) => ({ ...l, planned: caps.get(l.category) ?? l.usual, pot: caps.has(l.category) }));
  for (const p of plan.pots) {
    if (!f.everyday.some((l) => l.category === p.category)) {
      everyday.push({ category: p.category, group: groupOf(p.category, false), usual: 0, planned: p.cap, pot: true });
    }
  }
  const total = f.fixedTotal + everyday.reduce((s, l) => s + l.planned, 0) + plan.extras.reduce((s, e) => s + e.amount, 0) + plan.buffer;
  return { total: round2(total), everyday };
}

/** How the planned month went: total against plan, each pot against its cap. */
export function planReview(md: MonthData, plan: SavedPlan): PlanReview {
  const p = posted(md.rows);
  const everyday = p.filter((r) => !r.subscription && !isInstallment(r));
  return {
    planned: plan.total,
    spent: sumAmt(p),
    pots: plan.pots.map((pot) => ({ ...pot, spent: sumAmt(everyday.filter((r) => r.category === pot.category)) })),
    extras: plan.extras,
  };
}
