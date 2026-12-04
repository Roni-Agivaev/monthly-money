import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ setRatingDb: vi.fn(), upsertTarget: vi.fn() }));
vi.mock('../../src/data/supabase', () => ({
  ...db, fetchMerchantRules: vi.fn(), fetchRatings: vi.fn(), fetchTargets: vi.fn(), fetchTransactions: vi.fn(), setMerchantRule: vi.fn(),
}));

import { rate, saveTarget } from '../../src/ui/actions';
import { getState, resetState, setState } from '../../src/ui/store';

beforeEach(() => { resetState(); db.setRatingDb.mockReset(); db.upsertTarget.mockReset(); });

describe('rate', () => {
  it('shows the rating at once and keeps it when the save works', async () => {
    db.setRatingDb.mockResolvedValue(undefined);
    const p = rate('a', false);
    expect(getState().ratings.get('a')).toBe(false);
    await p;
    expect(db.setRatingDb).toHaveBeenCalledWith('a', false);
    expect(getState().ratings.get('a')).toBe(false);
  });
  it('puts the old rating back when the save fails', async () => {
    setState({ ratings: new Map([['a', true]]) });
    db.setRatingDb.mockRejectedValue(new Error('offline'));
    await expect(rate('a', null)).rejects.toThrow('offline');
    expect(getState().ratings.get('a')).toBe(true);
  });
});

describe('saveTarget', () => {
  it('replaces the target that starts in the same month', async () => {
    db.upsertTarget.mockResolvedValue(undefined);
    setState({ targets: [{ month_from: '2026-10', amount: 6000 }, { month_from: '2026-11', amount: 7000 }] });
    await saveTarget('2026-11', 6500);
    expect(getState().targets).toEqual([{ month_from: '2026-10', amount: 6000 }, { month_from: '2026-11', amount: 6500 }]);
  });
  it('changes nothing when the save fails', async () => {
    db.upsertTarget.mockRejectedValue(new Error('nope'));
    await expect(saveTarget('2026-11', 6500)).rejects.toThrow('nope');
    expect(getState().targets).toEqual([]);
  });
});
