import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import { worthCandidates, worthTally } from '../../src/insights/worth';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();
const EAT = 'Restaurants & cafés';
function rows() {
  return [
    tx({ id: 'a', date: '2026-11-02', merchant: 'Shoes', category: 'Fashion', amount_ils: 400 }),
    tx({ id: 'b', date: '2026-11-03', merchant: 'Bar', category: EAT, amount_ils: 120 }),
    tx({ id: 'c', date: '2026-11-04', merchant: 'Cafe', category: EAT, amount_ils: 20 }), // under ₪30
    tx({ id: 'd', date: '2026-11-05', merchant: 'Super', category: 'Groceries', amount_ils: 300 }), // Essentials
    tx({ id: 'e', date: '2026-11-06', merchant: 'Wolt', category: EAT, amount_ils: 90 }),
    tx({ id: 'f', date: '2026-11-07', merchant: 'Wolt', category: EAT, amount_ils: 90 }),
    tx({ id: 'g', date: '2026-11-08', merchant: 'Toy', category: 'Leisure & sport', amount_ils: 60 }),
    tx({ id: 'h', date: '2026-11-09', merchant: 'Toy', category: 'Leisure & sport', amount_ils: -60 }), // refunds g
  ];
}
const md = () => prepMonth(rows(), none, '2026-11');

describe('worthCandidates', () => {
  it('offers the biggest unrated optional purchases of ₪30+', () => {
    expect(worthCandidates(md(), new Map()).map((r) => r.id)).toEqual(['a', 'b', 'e']);
  });
  it('skips rated ones and breaks ties by date', () => {
    expect(worthCandidates(md(), new Map([['a', true], ['b', false]])).map((r) => r.id)).toEqual(['e', 'f']);
  });

  it('leaves out installment payments, which belong to an older purchase', () => {
    const extra = [...rows(), tx({ id: 'i', date: '2026-11-10', merchant: 'Store', category: 'Home', amount_ils: 900, tx_type: 'תשלומים', notes: 'תשלום 4 מתוך 12' })];
    expect(worthCandidates(prepMonth(extra, none, '2026-11'), new Map()).map((r) => r.id)).toEqual(['a', 'b', 'e']);
  });
});

describe('worthTally', () => {
  it('sums what was rated and what was not worth it, ignoring unknown ids', () => {
    expect(worthTally(md(), new Map([['a', true], ['e', false], ['f', false], ['zzz', false]]))).toEqual({
      ratedTotal: 580, notWorthTotal: 180, rated: 3, unrated: 1, topNotWorth: [{ merchant: 'Wolt', total: 180 }],
    });
  });
});
