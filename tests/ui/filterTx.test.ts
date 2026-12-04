import { describe, expect, it } from 'vitest';
import { filterTransactions, type TxFilter } from '../../src/ui/filterTx';
import { sampleTx } from '../helpers/tx';

const base: TxFilter = { month: '2026-11', category: null, card: null, query: '', sort: 'date' };

describe('filterTransactions', () => {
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
  it('sorts by amount', () => {
    expect(filterTransactions(sampleTx(), { ...base, sort: 'amount' })[0].merchant).toBe('Gym');
  });
});
