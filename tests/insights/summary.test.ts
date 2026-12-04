import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import { summary } from '../../src/insights/summary';
import { sampleTx } from '../helpers/tx';

const none = new Map<string, boolean>();

describe('summary', () => {
  it('summarizes November', () => {
    expect(summary(prepMonth(sampleTx(), none))).toEqual({
      month: '2026-11',
      total: 1049.9,
      purchases: 10,
      days: 30,
      partial: false,
      avgPerDay: 35,
      refunds: 29,
      pending: [{ merchant: 'SPOTIFY* MADEUP PLAN', amount: 20, currency: '$' }],
      topCategory: 'Leisure & sport',
      topCategoryWho: ['Gym'],
      optionalTotal: 620,
      optionalShare: 0.5905,
      recurringMonth: 169.9,
      recurringYear: 2038.8,
      prevMonth: '2026-10',
      prevTotal: 150,
      delta: 899.9,
      deltaPct: 5.9993,
    });
  });

  it('treats the latest month as partial when data stops early', () => {
    const early = sampleTx().filter((t) => t.date <= '2026-11-10');
    const s = summary(prepMonth(early, none))!;
    expect(s.days).toBe(10);
    expect(s.partial).toBe(true);
  });

  it('returns null with no data', () => {
    expect(summary(prepMonth([], none))).toBeNull();
  });
});
