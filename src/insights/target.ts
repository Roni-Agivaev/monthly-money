import type { MerchantRules, Transaction } from '../types';
import { round2, round4 } from './prep';
import { monthTotals, typical } from './stats';

export interface Target { month_from: string; amount: number }
export interface TargetProgress { share: number; over: number; projected: number | null }

/** The target in force for `month`: the one with the latest start on or before it. */
export function targetFor(targets: Target[], month: string): number | null {
  let best: Target | null = null;
  for (const t of targets) if (t.month_from <= month && (!best || t.month_from > best.month_from)) best = t;
  return best ? best.amount : null;
}

/** How far `total` is through `target`; a partial month also gets a straight-line projection. */
export function targetProgress(total: number, target: number, partial: boolean, lastDay: number, days: number): TargetProgress {
  return {
    share: round4(total / target),
    over: round2(total - target),
    projected: partial && lastDay > 0 ? Math.round((total / lastDay) * days) : null,
  };
}

const to100 = (v: number) => Math.round(v / 100) * 100;

/** The usual month, else the latest complete month less 10%; rounded to ₪100. */
export function suggestTarget(tx: Transaction[], rules: MerchantRules, month: string): number | null {
  const ty = typical(tx, rules, month);
  const latest = monthTotals(tx, rules).filter((m) => m.complete && m.month <= month).at(-1);
  const r = to100(ty ? ty.median : (latest?.total ?? 0) * 0.9);
  return r > 0 ? r : null;
}
