import { describe, expect, it } from 'vitest';
import { filterTransactions, type TxFilter } from '../../src/ui/filterTx';
import { sampleTx } from '../helpers/tx';

const base: TxFilter = { month: '2026-11', category: null, card: null, day: null, merchant: null, maxAmount: null, weekday: null, query: '', sort: 'date' };

describe('filterTransactions', () => {
  it('keeps only charged purchases under the amount limit', () => {
    const rows = filterTransactions(sampleTx(), { ...base, maxAmount: 50 });
    expect(rows.map((t) => t.merchant).sort()).toEqual(['Cafe', 'FOODAPP FOODAPP XX', 'Shop', 'Wash', 'Wash']);
  });
  it('keeps only one weekday', () => {
    const rows = filterTransactions(sampleTx(), { ...base, weekday: 0 }); // Sundays: 1st, 15th, 29th
    expect(rows.map((t) => t.date).sort()).toEqual(['2026-11-01', '2026-11-01', '2026-11-15', '2026-11-29']);
  });
  it('keeps the chosen month, newest first', () => {
    const rows = filterTransactions(sampleTx(), base);
    expect(rows).toHaveLength(13);
    expect(rows[0].merchant).toBe('SPOTIFY* MADEUP PLAN');
  });
  it('filters by category, card and search', () => {
    expect(filterTransactions(sampleTx(), { ...base, category: 'Restaurants & cafés' })).toHaveLength(4);
    expect(filterTransactions(sampleTx(), { ...base, card: '2222' })).toHaveLength(1);
    expect(filterTransactions(sampleTx(), { ...base, query: ' foodapp ' })).toHaveLength(2);
  });
  it('filters by exact day', () => {
    const rows = filterTransactions(sampleTx(), { ...base, day: '2026-11-05' });
    expect(rows.map((t) => t.merchant)).toEqual(['Wash', 'Wash']);
    expect(filterTransactions(sampleTx(), { ...base, day: '2026-11-02' })).toHaveLength(0);
  });
  it('filters by exact merchant, not a substring', () => {
    expect(filterTransactions(sampleTx(), { ...base, merchant: 'Shop' })).toHaveLength(2);
    expect(filterTransactions(sampleTx(), { ...base, merchant: 'FOODAPP' })).toHaveLength(0);
    expect(filterTransactions(sampleTx(), { ...base, merchant: 'Cafe', day: '2026-11-01' })).toHaveLength(1);
  });
  it('sorts by amount', () => {
    expect(filterTransactions(sampleTx(), { ...base, sort: 'amount' })[0].merchant).toBe('Gym');
  });
});
