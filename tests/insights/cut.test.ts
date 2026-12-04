import { describe, expect, it } from 'vitest';
import { cut, subs } from '../../src/insights/cut';
import { prepMonth } from '../../src/insights/prep';
import { sampleTx, tx } from '../helpers/tx';

const md = () => prepMonth(sampleTx(), new Map());

describe('cut', () => {
  it('lists the biggest things to cut, largest first', () => {
    const items = cut(md());
    expect(items.map((c) => [c.kind, c.label, c.total])).toEqual([
      ['Big one-off', 'Gym', 420],
      ['Habit', 'Eating out', 100],
      ['Habit', 'Shop', 100],
      ['Subscriptions', 'Your subscriptions', 69.9],
    ]);
  });
  it('gives structured details, with names and amounts kept apart from text', () => {
    const [gym, eat, shop, mine] = cut(md());
    expect(gym.detail).toEqual([{ name: 'Leisure & sport' }, { text: ' · ' }, { text: '3 Nov' }]);
    expect(eat.detail).toEqual([{ text: '2 times · biggest: ' }, { name: 'Bar' }, { text: ' ' }, { amount: 60 }]);
    expect(shop.detail).toEqual([{ text: '2 visits, ' }, { amount: 50 }, { text: ' each on average' }]);
    expect(mine.detail).toEqual([{ name: 'NETFLIX.COM SOMECITY XX' }, { text: ' ' }, { amount: 69.9 }]);
  });
  it('never counts bills as subscriptions to review, and lists at most 3 subscriptions', () => {
    const extra = ['A', 'B', 'C', 'D'].map((m, i) => tx({ date: '2026-11-0' + (i + 2), merchant: m + ' netflix', category: 'Telecom', amount_ils: 10 + i }));
    const mine = cut(prepMonth([...sampleTx(), ...extra], new Map())).find((c) => c.key === 'subscriptions')!;
    expect(mine.total).toBe(115.9);
    expect(mine.detail).toEqual([
      { name: 'NETFLIX.COM SOMECITY XX' }, { text: ' ' }, { amount: 69.9 }, { text: ' · ' },
      { name: 'D netflix' }, { text: ' ' }, { amount: 13 }, { text: ' · ' },
      { name: 'C netflix' }, { text: ' ' }, { amount: 12 },
      { text: ' · +2 more' },
    ]);
  });
});

describe('cut and installments', () => {
  it('leaves installment payments out of one-offs and habits', () => {
    const plan = (date: string, notes: string) => tx({ date, merchant: 'Sofa', category: 'Home', tx_type: 'תשלומים', notes, amount_ils: 500 });
    const t = [...sampleTx(), plan('2026-11-04', 'תשלום 3 מתוך 10'), plan('2026-11-06', 'תשלום 1 מתוך 4'),
      tx({ date: '2026-11-07', merchant: 'Lamp', category: 'Home', tx_type: 'תשלומים', amount_ils: 300 })];
    expect(cut(prepMonth(t, new Map())).map((c) => c.label)).not.toContain('Sofa');
    expect(cut(prepMonth(t, new Map())).map((c) => c.label)).not.toContain('Lamp');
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
