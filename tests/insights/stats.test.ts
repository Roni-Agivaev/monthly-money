import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import {
  basketMovers, categoryTrends, freshness, isCompleteDay, lastDataDay, monthTotals, pace, topMovers, typical, visitsVsBasket,
} from '../../src/insights/stats';
import { historyTx } from '../helpers/history';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();
const md = (month: string) => prepMonth(historyTx(), none, month);

describe('monthTotals', () => {
  it('totals each month by group and marks the partial latest month', () => {
    expect(monthTotals(historyTx(), none)).toEqual([
      { month: '2026-08', total: 200, byGroup: { Optional: 50, Recurring: 50, Essentials: 100 }, complete: true },
      { month: '2026-09', total: 400, byGroup: { Optional: 50, Recurring: 50, Essentials: 300 }, complete: true },
      { month: '2026-10', total: 2350, byGroup: { Optional: 2100, Recurring: 50, Essentials: 200 }, complete: true },
      { month: '2026-11', total: 235, byGroup: { Optional: 30, Recurring: 55, Essentials: 150 }, complete: false },
    ]);
  });
  it('treats the latest month as partial on day 26 of 30 and complete on day 27', () => {
    const t = [...historyTx(), tx({ date: '2026-11-26', merchant: 'Super', category: 'Groceries', amount_ils: 1 })];
    expect(monthTotals(t, none).at(-1)!.complete).toBe(false);
    expect(isCompleteDay('2026-11', 26)).toBe(false);
    expect(isCompleteDay('2026-11', 27)).toBe(true);
  });
  it('treats the latest month as complete within 3 days of its end', () => {
    const t = [...historyTx(), tx({ date: '2026-11-27', merchant: 'Super', category: 'Groceries', amount_ils: 1 })];
    expect(monthTotals(t, none).at(-1)!.complete).toBe(true);
  });
});

describe('lastDataDay', () => {
  it('is the last day with a posted row, ignoring pending', () => {
    const t = [...historyTx(), tx({ date: '2026-11-20', merchant: 'Shop', amount_ils: null, original_currency: '$' })];
    expect(lastDataDay(prepMonth(t, none, '2026-11'))).toBe(10);
    expect(lastDataDay(md('2026-10'))).toBe(20);
  });
  it('is 0 with no posted rows', () => {
    expect(lastDataDay(prepMonth([], none))).toBe(0);
  });
});

describe('typical', () => {
  it('compares a partial month to the typical pace at the same day', () => {
    expect(typical(historyTx(), none, '2026-11')).toEqual({
      median: 400, medianNoOneOffs: 350, min: 200, max: 2350, months: 3,
      thisMonth: 235, vsMedian: -65, vsMedianPct: -0.2167, oneOffThreshold: 1000,
    });
  });
  it('compares a complete month to the full median of the other complete months', () => {
    const t = typical(historyTx(), none, '2026-09')!;
    expect([t.median, t.months, t.thisMonth, t.vsMedian, t.vsMedianPct]).toEqual([1275, 2, 400, -875, -0.6863]);
  });
  it('raises the one-off threshold to the 95th percentile of purchases when that is above ₪1,000', () => {
    const big = [3000, 3000, 3000, 3000].map((a, i) => tx({ date: `2026-0${i + 4}-01`, merchant: 'Big', amount_ils: a }));
    expect(typical([...historyTx(), ...big], none, '2026-11')!.oneOffThreshold).toBe(3000);
  });
  it('needs at least 2 other complete months', () => {
    expect(typical(historyTx().filter((t) => t.month >= '2026-10'), none, '2026-11')).toBeNull();
  });
});

describe('gap months', () => {
  const gap = () => [
    tx({ date: '2026-09-03', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 100 }),
    tx({ date: '2026-11-03', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 60 }),
  ];
  it('has no last-month pace line, but visitsVsBasket compares with the previous saved month', () => {
    expect(pace(gap(), none, '2026-11').lastMonth).toBeNull();
    expect(visitsVsBasket(prepMonth(gap(), none, '2026-11'), 'Restaurants & cafés')).toMatchObject({ visitsPrev: 1, avgPrev: 100, delta: -40 });
  });
});

describe('pace', () => {
  it('draws this month to the last data day, last month in full, and the typical median', () => {
    const p = pace(historyTx(), none, '2026-11');
    expect(p.lastDay).toBe(10);
    expect(p.daysInMonth).toBe(30);
    expect(p.thisMonth).toHaveLength(10);
    expect(p.thisMonth.map((d) => d.value)).toEqual([0, 150, 150, 150, 150, 150, 150, 150, 205, 235]);
    expect(p.lastMonth).toHaveLength(31);
    expect(p.lastMonth!.at(-1)).toEqual({ day: 31, value: 2350 });
    expect(p.typical).toHaveLength(31);
    expect(p.typical![9]).toEqual({ day: 10, value: 300 });
    expect(p.typical![30]).toEqual({ day: 31, value: 400 }); // September clamps to its 30th
    expect(p.atDay).toEqual({ day: 10, thisMonth: 235, lastMonth: 300, typical: 300 });
  });
  it('has no last month or typical line when there is no history', () => {
    const p = pace(historyTx().filter((t) => t.month === '2026-08'), none, '2026-08');
    expect(p.lastMonth).toBeNull();
    expect(p.typical).toBeNull();
    expect(p.lastDay).toBe(10); // August is the latest month here, so it stops at its last data day
    expect(p.atDay).toEqual({ day: 10, thisMonth: 200, lastMonth: null, typical: null });
  });
});

describe('topMovers', () => {
  it('ranks categories by change against the usual of up to 3 earlier complete months', () => {
    expect(topMovers(historyTx(), none, '2026-10')).toEqual([
      { category: 'Electronics', group: 'Optional', now: 2000, usual: 0, delta: 2000, deltaPct: null },
      { category: 'Restaurants & cafés', group: 'Optional', now: 100, usual: 50, delta: 50, deltaPct: 1 },
    ]);
  });
  it('on a partial month compares with earlier months up to the same day, not their full-month averages', () => {
    const g = (date: string, amount_ils: number) => tx({ date, merchant: 'Super', category: 'Groceries', amount_ils });
    const t = [
      ...['08', '09', '10'].flatMap((m) => [g(`2026-${m}-02`, 300), g(`2026-${m}-20`, 500)]),
      g('2026-11-05', 350),
    ];
    expect(freshness(prepMonth(t, none, '2026-11')).partial).toBe(true);
    expect(topMovers(t, none, '2026-11')).toEqual([
      { category: 'Groceries', group: 'Essentials', now: 350, usual: 300, delta: 50, deltaPct: 0.1667 },
    ]);
  });
  it('returns the top n only', () => {
    expect(topMovers(historyTx(), none, '2026-10', 1).map((m) => m.category)).toEqual(['Electronics']);
  });
  it('has no movers without earlier months', () => {
    expect(topMovers(historyTx(), none, '2026-08')).toEqual([]);
  });
});

describe('categoryTrends', () => {
  it('gives every category a total for every saved month', () => {
    const trends = categoryTrends(historyTx(), none);
    expect(trends.get('Electronics')).toEqual([
      { month: '2026-08', total: 0 }, { month: '2026-09', total: 0 },
      { month: '2026-10', total: 2000 }, { month: '2026-11', total: 0 },
    ]);
    expect([...trends.keys()].sort()).toEqual(['Electronics', 'Groceries', 'Restaurants & cafés', 'Telecom']);
  });
});

describe('visitsVsBasket', () => {
  it('splits the change into fewer visits and a smaller basket', () => {
    expect(visitsVsBasket(md('2026-10'), 'Restaurants & cafés')).toEqual({
      visitsNow: 2, visitsPrev: 1, avgNow: 50, avgPrev: 50, fromVisits: 50, fromBasket: 0, delta: 50,
    });
  });
  it('compares a partial month with the previous month cut at the same day', () => {
    // November runs to the 10th, so October's café visit on the 20th is not counted.
    expect(visitsVsBasket(md('2026-11'), 'Restaurants & cafés')).toEqual({
      visitsNow: 1, visitsPrev: 1, avgNow: 30, avgPrev: 50, fromVisits: 0, fromBasket: -20, delta: -20,
    });
    expect(basketMovers(md('2026-11')).map((b) => [b.category, b.delta])).toEqual([['Groceries', -50]]);
  });
  it('adds up to the change in purchase totals', () => {
    const v = visitsVsBasket(md('2026-10'), 'Groceries')!;
    expect(v.fromVisits + v.fromBasket).toBeCloseTo(v.delta);
    expect(v.delta).toBe(-100);
  });
  it('keeps the two parts summing exactly to the change with fractional averages', () => {
    const cafe = (date: string, amount_ils: number) => tx({ date, merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils });
    const t = [
      cafe('2026-10-01', 3.33), cafe('2026-10-02', 3.33), cafe('2026-10-03', 3.34),
      cafe('2026-11-01', 4.17), cafe('2026-11-02', 4.17), cafe('2026-11-03', 4.17), cafe('2026-11-04', 4.16),
    ];
    const v = visitsVsBasket(prepMonth(t, none, '2026-11'), 'Restaurants & cafés')!;
    expect(v.delta).toBe(6.67);
    expect(Math.round((v.fromVisits + v.fromBasket) * 100) / 100).toBe(v.delta);
    expect(v.fromBasket).toBe(Math.round((v.delta - v.fromVisits) * 100) / 100);
  });
  it('is null without a previous month or previous visits', () => {
    expect(visitsVsBasket(md('2026-08'), 'Groceries')).toBeNull();
    expect(visitsVsBasket(md('2026-10'), 'Electronics')).toBeNull();
  });
  it('lists the categories with the largest change, ignoring small ones', () => {
    expect(basketMovers(md('2026-10')).map((b) => [b.category, b.delta])).toEqual([
      ['Groceries', -100], ['Restaurants & cafés', 50],
    ]);
  });
});

describe('freshness', () => {
  it('reports the posted date range and whether the month is partial', () => {
    expect(freshness(md('2026-11'))).toEqual({ from: '2026-11-02', to: '2026-11-10', lastDay: 10, partial: true });
    expect(freshness(md('2026-10'))).toEqual({ from: '2026-10-05', to: '2026-10-20', lastDay: 20, partial: false });
  });
  it('is empty with no data', () => {
    expect(freshness(prepMonth([], none))).toEqual({ from: null, to: null, lastDay: 0, partial: false });
  });
});
