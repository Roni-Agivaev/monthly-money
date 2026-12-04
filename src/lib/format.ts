import * as d3 from 'd3';

const f0 = d3.format(',.0f');
const f2 = d3.format(',.2f');
const fTrim = d3.format(',.2~f');
const fPct = d3.format('.0%');
const fDay = d3.utcFormat('%-d %b');
const fMonth = d3.utcFormat('%B %Y');

export const ils = (v: number): string => (v < 0 ? '−' : '') + '₪' + f0(Math.abs(v));
export const ils2 = (v: number): string => (v < 0 ? '−' : '') + '₪' + f2(Math.abs(v));
export const pct = (v: number): string => fPct(v);
export const money = (amount: number, currency: string): string =>
  currency === '₪' ? ils2(amount) : (amount < 0 ? '−' : '') + currency + fTrim(Math.abs(amount));
export const dayLabel = (iso: string): string => fDay(new Date(iso + 'T00:00:00Z'));
export const monthLabel = (month: string): string => fMonth(new Date(month + '-01T00:00:00Z'));
/** "3 – 9 Aug"-style range of two dates, with the year added when it is not `currentYear`. */
export const dayRange = (from: string, to: string, currentYear: number): string =>
  `${dayLabel(from)} – ${dayLabel(to)}` + (Number(to.slice(0, 4)) === currentYear ? '' : ` ${to.slice(0, 4)}`);
