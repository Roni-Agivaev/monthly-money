import { purchases, sumAmt, sumBy, type MonthData, type Row } from './prep';
import { isInstallment } from './recurring';

export type Ratings = Map<string, boolean>;
export const WORTH_MIN = 30;
export interface WorthTally {
  ratedTotal: number; notWorthTotal: number; rated: number; unrated: number;
  topNotWorth: { merchant: string; total: number }[];
}

/** Optional purchases worth asking about: charged, not refunded, ₪30 or more, and not an installment of an older buy. */
const pool = (md: MonthData): Row[] =>
  purchases(md.rows).filter((r) => r.group === 'Optional' && r.amt >= WORTH_MIN && !isInstallment(r));

/** The biggest purchases still waiting for a rating, oldest first on ties. */
export function worthCandidates(md: MonthData, ratings: Ratings, n = 3): Row[] {
  return pool(md).filter((r) => !ratings.has(r.id))
    .sort((a, b) => b.amt - a.amt || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, n);
}

export function worthTally(md: MonthData, ratings: Ratings): WorthTally {
  const p = pool(md);
  const rated = p.filter((r) => ratings.has(r.id));
  const nope = rated.filter((r) => ratings.get(r.id) === false);
  return {
    ratedTotal: sumAmt(rated), notWorthTotal: sumAmt(nope), rated: rated.length, unrated: p.length - rated.length,
    topNotWorth: sumBy(nope, (r) => r.merchant).slice(0, 3).map(([merchant, total]) => ({ merchant, total })),
  };
}
