import { groupOf, STANDING_ORDER } from '../domain/classify';
import type { Group, MerchantRules, Transaction } from '../types';
import { defaultMonth, posted, purchases, round2, sumAmt, sumBy, toRows, type MonthData, type Row } from './prep';
import { installments, isInstallment, recurring } from './recurring';
import { addMonths, median, monthTotals, quantile } from './stats';

export interface PlanPot { category: string; cap: number }
/** Something extra you know is coming; `category` tags it so the review can check it. */
export interface PlanExtra { name: string; amount: number; category?: string }
export interface PlanInput { pots: PlanPot[]; extras: PlanExtra[]; buffer: number }
/** `forecast` is what the app predicted when the plan was saved, kept so later forecasts can learn from the miss. */
export interface SavedPlan extends PlanInput { month: string; total: number; forecast?: number | null }
export interface FixedLine { label: string; kind: 'Bill' | 'Subscription' | 'Installment'; amount: number; note: string | null }
export interface EverydayLine { category: string; group: Group; usual: number; top: string[] }
export interface PlannedLine extends EverydayLine { planned: number; pot: boolean }
/** A category you spend on some months but not others, as a monthly average. */
export interface OccasionalLine { category: string; monthly: number; months: number; top: string[] }
/** Past plans checked against what you really spent. */
export interface Learned { checked: { month: string; expected: number; actual: number }[]; raise: number; accuracy: number | null }
export interface Forecast {
  month: string; latest: string; basedOn: string[];
  fixed: FixedLine[]; fixedTotal: number;
  everyday: EverydayLine[]; everydayTotal: number;
  occasional: OccasionalLine[]; occasionalTotal: number; oneOffMonthly: number;
  learned: Learned;
  /** Now-and-then spending, one-offs and the learned raise, to the nearest ₪50. */
  buffer: number;
  /** fixed + everyday + buffer: the forecast before any pots or extras. */
  total: number;
  usualMonth: number; oneOffThreshold: number;
}
export interface PlanReview {
  planned: number; spent: number;
  pots: { category: string; cap: number; spent: number }[];
  extras: (PlanExtra & { spent: number | null })[];
}

export const MAX_POTS = 4;
const BASE_MONTHS = 6;
const LEARN_FROM = 3;
const STEADY = 0.1;
const LIVE = new Set(['active', 'new', 'due', 'pending']);

const monthIndex = (m: string) => { const [y, mo] = m.split('-').map(Number); return y * 12 + mo; };
const monthsBetween = (from: string, to: string) => monthIndex(to) - monthIndex(from);
const to50 = (v: number) => Math.round(v / 50) * 50;
const isStandingOrder = (r: Row) => r.tx_type === STANDING_ORDER || !!r.notes?.includes(STANDING_ORDER);

/** Recent months count more: month i of n weighs i + 1. */
function weightedMean(values: number[]): number {
  const w = values.reduce((s, _, i) => s + i + 1, 0);
  return Math.round(values.reduce((s, v, i) => s + v * (i + 1), 0) / w);
}

/** The biggest two shops in a list of rows. */
const topShops = (rows: Row[]): string[] => sumBy(rows, (r) => r.merchant).slice(0, 2).map(([m]) => m);

/**
 * A subscription counts as a fixed monthly cost only when it really behaves like one: you marked it so, it is a
 * standing order, or it was charged in two or more months with the last two within 10% and no refund in the latest.
 */
function isSteady(merchant: string, rows: Row[], months: string[], latest: string, rules: MerchantRules): boolean {
  if (rules.get(merchant) === true) return true;
  const mine = rows.filter((r) => r.merchant === merchant);
  if (mine.some(isStandingOrder)) return true;
  if (mine.some((r) => r.month === latest && (r.status === 'refund' || r.amt < 0))) return false;
  const charged = months.map((m) => sumAmt(purchases(mine).filter((r) => r.month === m))).filter((v) => v > 0);
  if (charged.length < 2) return false;
  const [a, b] = charged.slice(-2);
  return Math.abs(a - b) <= STEADY * Math.max(a, b);
}

/** Saved plans for finished months against what was really spent; a raise when you usually go over. */
function learn(plans: SavedPlan[], rows: Row[], complete: string[]): Learned {
  const checked = plans
    .filter((p) => complete.includes(p.month))
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-LEARN_FROM)
    .map((p) => ({ month: p.month, expected: p.forecast ?? p.total, actual: sumAmt(posted(rows).filter((r) => r.month === p.month)) }));
  if (!checked.length) return { checked, raise: 0, accuracy: null };
  const miss = checked.reduce((s, c) => s + c.actual - c.expected, 0) / checked.length;
  const off = checked.filter((c) => c.actual > 0).map((c) => Math.abs(c.actual - c.expected) / c.actual);
  return {
    checked,
    raise: miss > 0 ? to50(miss) : 0,
    accuracy: checked.length >= 2 && off.length ? Math.round((off.reduce((s, v) => s + v, 0) / off.length) * 100) : null,
  };
}

/**
 * Next month's likely cost, from up to 6 finished months: steady fixed costs, categories you spend on (nearly) every
 * month, and one buffer for now-and-then categories and big one-offs, raised by how far past plans fell short.
 */
export function forecast(tx: Transaction[], rules: MerchantRules, plans: SavedPlan[] = []): Forecast | null {
  const latest = defaultMonth(tx);
  if (!latest) return null;
  const month = addMonths(latest, 1);

  const complete = monthTotals(tx, rules).filter((m) => m.complete && m.month <= latest).map((m) => m.month);
  const basedOn = complete.length ? complete.slice(-BASE_MONTHS) : [latest];
  const n = basedOn.length;

  const rows = toRows(tx, rules);
  const seen = [...new Set([...basedOn, latest])].sort();
  const steady = recurring(tx, rules, latest)
    .filter((r) => LIVE.has(r.state) && (r.amount ?? r.prevAmount) !== null && isSteady(r.merchant, rows, seen, latest, rules));
  const fixed: FixedLine[] = [
    ...steady.map((r): FixedLine => ({ label: r.merchant, kind: r.kind, amount: (r.amount ?? r.prevAmount)!, note: null })),
    ...installments(tx, latest)
      .filter((x) => x.endsMonth >= month)
      .map((x): FixedLine => ({ label: x.merchant, kind: 'Installment', amount: x.amount, note: `payment ${x.of - monthsBetween(month, x.endsMonth)} of ${x.of}` })),
  ].sort((a, b) => b.amount - a.amount);
  const fixedMerchants = new Set(steady.map((r) => r.merchant));

  const all = purchases(rows);
  const oneOffThreshold = round2(Math.max(1000, quantile(all.map((r) => r.amt), 0.95)));
  // Subscriptions that aren't steady count as ordinary spending in their category.
  const base = all.filter((r) => basedOn.includes(r.month) && !fixedMerchants.has(r.merchant) && !isInstallment(r));
  const everydayRows = base.filter((r) => r.amt < oneOffThreshold);
  const oneOffs = base.filter((r) => r.amt >= oneOffThreshold);

  // Regular: spent in every month, allowing one miss in four.
  const regularMin = n - Math.floor(n / 4);
  const everyday: EverydayLine[] = [];
  const occasional: OccasionalLine[] = [];
  for (const category of new Set(everydayRows.map((r) => r.category))) {
    const mine = everydayRows.filter((r) => r.category === category);
    const perMonth = basedOn.map((m) => sumAmt(mine.filter((r) => r.month === m)));
    const months = perMonth.filter((v) => v > 0).length;
    if (!months) continue;
    if (months >= regularMin) everyday.push({ category, group: groupOf(category, false), usual: weightedMean(perMonth), top: topShops(mine) });
    else occasional.push({ category, monthly: Math.round(sumAmt(mine) / n), months, top: topShops(mine) });
  }
  everyday.sort((a, b) => b.usual - a.usual || a.category.localeCompare(b.category));
  occasional.sort((a, b) => b.monthly - a.monthly || a.category.localeCompare(b.category));

  const everydayTotal = round2(everyday.reduce((s, l) => s + l.usual, 0));
  const occasionalTotal = occasional.reduce((s, l) => s + l.monthly, 0);
  const oneOffMonthly = Math.round(sumAmt(oneOffs) / n);
  const learned = learn(plans, rows, complete);
  const buffer = to50(occasionalTotal + oneOffMonthly + learned.raise);
  const fixedTotal = round2(fixed.reduce((s, l) => s + l.amount, 0));
  const totals = basedOn.map((m) => sumAmt(posted(rows).filter((r) => r.month === m)));
  return {
    month, latest, basedOn,
    fixed, fixedTotal,
    everyday, everydayTotal,
    occasional, occasionalTotal, oneOffMonthly,
    learned, buffer,
    total: round2(fixedTotal + everydayTotal + buffer),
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
      everyday.push({ category: p.category, group: groupOf(p.category, false), usual: 0, top: [], planned: p.cap, pot: true });
    }
  }
  const total = f.fixedTotal + everyday.reduce((s, l) => s + l.planned, 0) + plan.extras.reduce((s, e) => s + e.amount, 0) + plan.buffer;
  return { total: round2(total), everyday };
}

/** How the planned month went: total against plan, each pot against its cap, each tagged extra against its category. */
export function planReview(md: MonthData, plan: SavedPlan): PlanReview {
  const p = posted(md.rows);
  const everyday = p.filter((r) => !r.subscription && !isInstallment(r));
  const spentOn = (category: string) => sumAmt(everyday.filter((r) => r.category === category));
  return {
    planned: plan.total,
    spent: sumAmt(p),
    pots: plan.pots.map((pot) => ({ ...pot, spent: spentOn(pot.category) })),
    extras: plan.extras.map((e) => ({ ...e, spent: e.category ? spentOn(e.category) : null })),
  };
}
