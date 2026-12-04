import { describe, expect, it } from 'vitest';
import { defaultMonth, prepMonth } from '../../src/insights/prep';
import { sampleTx, tx } from '../helpers/tx';

const none = new Map<string, boolean>();

describe('prepMonth', () => {
  it('defaults to the latest month and finds the previous one', () => {
    const md = prepMonth(sampleTx(), none);
    expect(md.months).toEqual(['2026-10', '2026-11']);
    expect(md.month).toBe('2026-11');
    expect(md.prevMonth).toBe('2026-10');
    expect(md.rows).toHaveLength(13);
    expect(md.prev).toHaveLength(2);
  });

  it('honours a chosen month and ignores an unknown one', () => {
    expect(prepMonth(sampleTx(), none, '2026-10')).toMatchObject({ month: '2026-10', prevMonth: null });
    expect(prepMonth(sampleTx(), none, '1999-01').month).toBe('2026-11');
  });

  it('pairs a refund with the charge it cancels', () => {
    const foodapp = prepMonth(sampleTx(), none).rows.filter((r) => r.merchant === 'FOODAPP FOODAPP XX');
    expect(foodapp.map((r) => r.paired)).toEqual([true, true]);
  });

  it('classifies groups', () => {
    const rows = prepMonth(sampleTx(), none).rows;
    const g = (m: string) => rows.find((r) => r.merchant === m)!.group;
    expect([g('Insure'), g('Super'), g('Gym')]).toEqual(['Recurring', 'Essentials', 'Optional']);
  });

  it('defaults to the latest month with a posted row, not a pending-only one', () => {
    const data = [...sampleTx(), tx({ date: '2026-12-01', merchant: 'Later', amount_ils: null, original_amount: 5 })];
    expect(prepMonth(data, none).month).toBe('2026-11');
    expect(defaultMonth(data)).toBe('2026-11');
  });

  it('falls back to the latest month when every row is pending', () => {
    const data = [
      tx({ date: '2026-10-01', merchant: 'A', amount_ils: null }),
      tx({ date: '2026-12-01', merchant: 'B', amount_ils: null }),
    ];
    expect(defaultMonth(data)).toBe('2026-12');
    expect(defaultMonth([])).toBeNull();
  });

  it('handles no data', () => {
    expect(prepMonth([], none)).toEqual({ months: [], month: null, prevMonth: null, rows: [], prev: [] });
  });
});
