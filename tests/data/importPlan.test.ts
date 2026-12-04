import { describe, expect, it } from 'vitest';
import { describePlan, planImport } from '../../src/data/importPlan';
import { sampleTx, tx } from '../helpers/tx';

describe('planImport', () => {
  it('saves everything on a first import', () => {
    const p = planImport(sampleTx(), []);
    expect(p.newCount).toBe(15);
    expect(p.toSave).toHaveLength(15);
  });

  it('saves nothing when the same file is added again', () => {
    const all = sampleTx();
    const p = planImport(all, all.map((t) => ({ ...t })));
    expect(p).toMatchObject({ newCount: 0, unchangedCount: 15, billedCount: 0, updatedCount: 0 });
    expect(p.toSave).toHaveLength(0);
  });

  it('updates a pending charge once it is billed', () => {
    const pending = tx({ id: 'a', date: '2026-11-29', merchant: 'X', amount_ils: null, original_amount: 20, original_currency: '$' });
    const billed = { ...pending, status: 'charged' as const, amount_ils: 74.5 };
    const p = planImport([billed], [pending]);
    expect(p.billedCount).toBe(1);
    expect(p.toSave).toEqual([billed]);
  });

  it('never turns a billed charge back into pending', () => {
    const billed = tx({ id: 'a', date: '2026-11-29', merchant: 'X', amount_ils: 74.5 });
    const pending = { ...billed, status: 'pending' as const, amount_ils: null };
    const p = planImport([pending], [billed]);
    expect(p.unchangedCount).toBe(1);
    expect(p.toSave).toHaveLength(0);
  });

  it('re-saves a row whose details changed', () => {
    const old = tx({ id: 'a', date: '2026-11-01', merchant: 'X', amount_ils: 10, category: 'Other' });
    const p = planImport([{ ...old, category: 'Groceries' }], [old]);
    expect(p.updatedCount).toBe(1);
    expect(p.toSave).toHaveLength(1);
  });
});

describe('describePlan', () => {
  it('summarizes a first import', () => {
    const one = [tx({ date: '2026-11-01', merchant: 'X', amount_ils: 10 })];
    expect(describePlan(planImport(one, []), [])).toEqual(['1 new transaction']);
  });

  it('says when there is nothing to save, and lists unknown categories', () => {
    const all = sampleTx();
    expect(describePlan(planImport(all, all), ['חיות מחמד'])).toEqual([
      'Nothing new to save — this file is already in.',
      '15 already saved',
      'Unknown categories (kept in Hebrew): חיות מחמד',
    ]);
  });
});
