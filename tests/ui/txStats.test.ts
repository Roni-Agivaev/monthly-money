import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import { filterTransactions, groupByDay, pendingIls, pickerValues, type TxFilter } from '../../src/ui/filterTx';
import { dataSummary, merchantMonthAmount, merchantStats } from '../../src/ui/txStats';
import { sampleTx, tx } from '../helpers/tx';

const base: TxFilter = { month: '2026-11', category: null, card: null, day: null, merchant: null, maxAmount: null, weekday: null, query: '', sort: 'date' };

describe('pickerValues', () => {
  it('sorts unique values and keeps an active value that is not in the month', () => {
    expect(pickerValues(['b', 'a', 'b'], null)).toEqual(['a', 'b']);
    expect(pickerValues(['b', 'a'], 'z')).toEqual(['a', 'b', 'z']);
    expect(pickerValues(['b', 'a'], 'a')).toEqual(['a', 'b']);
  });
});

describe('groupByDay', () => {
  it('groups newest-first rows by date with the posted total of each day', () => {
    const groups = groupByDay(filterTransactions(sampleTx(), base));
    expect(groups[0]).toMatchObject({ date: '2026-11-29', total: 0 }); // only a pending row
    expect(groups[0].rows).toHaveLength(1);
    const d5 = groups.find((g) => g.date === '2026-11-05')!;
    expect(d5.total).toBe(60);
    expect(d5.rows).toHaveLength(2);
    expect(groups.map((g) => g.date)).toEqual([...new Set(groups.map((g) => g.date))]);
    expect(groups.find((g) => g.date === '2026-11-16')!.total).toBe(-29); // refund day nets negative
  });
});

describe('pendingIls', () => {
  it('maps a pending row id to its ₪ estimate from the latest posted rate', () => {
    const all = [
      ...sampleTx(),
      tx({ date: '2026-11-10', merchant: 'STEAM', amount_ils: 36, original_amount: 10, original_currency: '$' }),
    ];
    const md = prepMonth(all, new Map(), '2026-11');
    const pending = all.find((t) => t.status === 'pending')!;
    expect(pendingIls(all, md).get(pending.id)).toBe(72);
  });
  it('has no entry when no rate is known', () => {
    const all = sampleTx();
    expect(pendingIls(all, prepMonth(all, new Map(), '2026-11')).size).toBe(0);
  });
});

describe('merchantStats', () => {
  it('counts visits, net total, average and first month across all data', () => {
    const s = merchantStats(sampleTx(), 'Cafe')!;
    expect(s).toEqual({ visits: 2, total: 90, average: 45, since: '2026-10' });
  });
  it('nets refunds and ignores pending rows', () => {
    expect(merchantStats(sampleTx(), 'FOODAPP FOODAPP XX')).toEqual({ visits: 1, total: 0, average: 0, since: '2026-11' });
    expect(merchantStats(sampleTx(), 'SPOTIFY* MADEUP PLAN')).toBeNull();
  });
});

describe('merchantMonthAmount', () => {
  it('sums the posted amount for that business in one month', () => {
    expect(merchantMonthAmount(sampleTx(), 'Shop', '2026-11')).toBe(100);
    expect(merchantMonthAmount(sampleTx(), 'Cafe', '2026-10')).toBe(50);
    expect(merchantMonthAmount(sampleTx(), 'SPOTIFY* MADEUP PLAN', '2026-11')).toBe(0);
  });
});

describe('dataSummary', () => {
  it('describes months, span, count and newest date', () => {
    expect(dataSummary(sampleTx())).toBe('2 months (Oct–Nov 2026) · 15 transactions · newest 29 Nov');
  });
  it('spans years and handles a single month and no data', () => {
    expect(dataSummary([tx({ date: '2025-12-02', merchant: 'A', amount_ils: 1 }), tx({ date: '2026-01-03', merchant: 'B', amount_ils: 1 })]))
      .toBe('2 months (Dec 2025–Jan 2026) · 2 transactions · newest 3 Jan');
    expect(dataSummary([tx({ date: '2026-11-02', merchant: 'A', amount_ils: 1 })])).toBe('1 month (Nov 2026) · 1 transaction · newest 2 Nov');
    expect(dataSummary([])).toBe('Nothing saved yet.');
  });
});
