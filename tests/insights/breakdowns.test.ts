import { describe, expect, it } from 'vitest';
import { byCategory, cards, daily, monthly, split } from '../../src/insights/breakdowns';
import { prepMonth } from '../../src/insights/prep';
import { historyTx } from '../helpers/history';
import { sampleTx } from '../helpers/tx';

const md = () => prepMonth(sampleTx(), new Map());

describe('split', () => {
  it('splits the month into optional, recurring and essentials', () => {
    expect(split(md())).toEqual([
      { group: 'Optional', total: 620, share: 0.591 },
      { group: 'Recurring', total: 169.9, share: 0.162 },
      { group: 'Essentials', total: 260, share: 0.248 },
    ]);
  });
});

describe('byCategory', () => {
  it('ranks categories and compares with last month', () => {
    const cats = byCategory(md());
    expect(cats.map((c) => c.category).slice(0, 2)).toEqual(['Leisure & sport', 'Groceries']);
    expect(cats.find((c) => c.category === 'Restaurants & cafés')).toEqual({
      category: 'Restaurants & cafés', total: 100, share: 0.095, count: 2, group: 'Optional',
      who: [['Bar', 60], ['Cafe', 40]], prevTotal: 50, delta: 50,
    });
  });
});

describe('byCategory in a partial month', () => {
  it('compares with the previous month cut at the same day of the month', () => {
    const cats = byCategory(prepMonth(historyTx(), new Map(), '2026-11'));
    // November runs to the 10th: October up to the 10th had groceries ₪200 and one café visit ₪50.
    expect(cats.find((c) => c.category === 'Groceries')).toMatchObject({ prevTotal: 200, delta: -50 });
    expect(cats.find((c) => c.category === 'Restaurants & cafés')).toMatchObject({ prevTotal: 50, delta: -20 });
  });
  it('compares a complete month with the whole previous month', () => {
    const cats = byCategory(prepMonth(historyTx(), new Map(), '2026-10'));
    expect(cats.find((c) => c.category === 'Restaurants & cafés')).toMatchObject({ prevTotal: 50, delta: 50 });
  });
});

describe('daily', () => {
  it('has one row per day with a running total', () => {
    const days = daily(md());
    expect(days).toHaveLength(30);
    expect(days[0]).toEqual({ date: '2026-11-01', total: 240, cumulative: 240, count: 2, biggest: { merchant: 'Super', amount: 200 } });
    expect(days[15].total).toBe(-29);
    expect(days[29].cumulative).toBe(1049.9);
  });
});

describe('monthly and cards', () => {
  it('totals every month', () => {
    expect(monthly(sampleTx())).toEqual([{ month: '2026-10', total: 150 }, { month: '2026-11', total: 1049.9 }]);
  });
  it('totals each card', () => {
    expect(cards(md())).toEqual([{ card: '1111', total: 980 }, { card: '2222', total: 69.9 }]);
  });
});
