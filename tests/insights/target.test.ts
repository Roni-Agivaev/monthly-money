import { describe, expect, it } from 'vitest';
import { suggestTarget, targetFor, targetProgress } from '../../src/insights/target';
import { historyTx } from '../helpers/history';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();

describe('targetFor', () => {
  const targets = [{ month_from: '2026-09', amount: 6000 }, { month_from: '2026-11', amount: 7000 }];
  it('uses the latest target that started on or before the month', () => {
    expect(targetFor(targets, '2026-10')).toBe(6000);
    expect(targetFor(targets, '2026-11')).toBe(7000);
    expect(targetFor(targets, '2026-12')).toBe(7000);
  });
  it('is null before the first target, or with none', () => {
    expect(targetFor(targets, '2026-08')).toBeNull();
    expect(targetFor([], '2026-11')).toBeNull();
  });
});

describe('targetProgress', () => {
  it('reports share and distance for a finished month, with no projection', () => {
    expect(targetProgress(6240, 7000, false, 30, 30)).toEqual({ share: 0.8914, over: -760, projected: null });
  });
  it('projects a partial month linearly', () => {
    expect(targetProgress(3000, 7000, true, 10, 30)).toEqual({ share: 0.4286, over: -4000, projected: 9000 });
  });
});

describe('suggestTarget', () => {
  it('suggests the usual month rounded to ₪100', () => {
    expect(suggestTarget(historyTx(), none, '2026-11')).toBe(400); // median of Aug 200, Sep 400, Oct 2,350
  });
  it('falls back to the latest complete month minus 10%', () => {
    expect(suggestTarget([tx({ date: '2026-11-30', merchant: 'A', amount_ils: 6240 })], none, '2026-11')).toBe(5600);
  });
  it('is null when no month is complete yet', () => {
    expect(suggestTarget([tx({ date: '2026-11-10', merchant: 'A', amount_ils: 500 })], none, '2026-11')).toBeNull();
  });
});
