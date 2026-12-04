import { describe, expect, it } from 'vitest';
import { cut, subs } from '../../src/insights/cut';
import { prepMonth } from '../../src/insights/prep';
import { sampleTx } from '../helpers/tx';

const md = () => prepMonth(sampleTx(), new Map());

describe('cut', () => {
  it('lists the biggest things to cut, largest first', () => {
    const items = cut(md());
    expect(items.map((c) => [c.kind, c.label, c.total])).toEqual([
      ['Big one-off', 'Gym', 420],
      ['Recurring', 'Subscriptions to review', 169.9],
      ['Habit', 'Eating out', 100],
      ['Habit', 'Shop', 100],
    ]);
    expect(items[2].detail).toBe('2 times · biggest: Bar ₪60');
  });
});

describe('subs', () => {
  it('lists active subscriptions first, then pending', () => {
    expect(subs(md())).toEqual([
      { merchant: 'Insure', state: 'active', amount: 100, original: null },
      { merchant: 'NETFLIX.COM SOMECITY XX', state: 'active', amount: 69.9, original: null },
      { merchant: 'SPOTIFY* MADEUP PLAN', state: 'pending', amount: null, original: '$20' },
    ]);
  });
});
