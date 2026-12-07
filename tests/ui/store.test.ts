import { describe, expect, it } from 'vitest';
import { getEpoch, getState, resetState, setState } from '../../src/ui/store';

describe('store epoch', () => {
  it('increments on resetState so in-flight work can detect a sign-out', () => {
    const before = getEpoch();
    setState({ loading: true });
    expect(getEpoch()).toBe(before);
    resetState();
    expect(getEpoch()).toBe(before + 1);
    expect(getState().loading).toBe(false);
  });
});

describe('month changes', () => {
  it('clear the day filter, which belongs to the old month', () => {
    resetState();
    setState({ month: '2026-11', day: '2026-11-15', category: 'Groceries' });
    setState({ month: '2026-10' });
    expect(getState()).toMatchObject({ month: '2026-10', day: null, category: 'Groceries' });
  });
  it('keep the day filter when the month stays the same', () => {
    resetState();
    setState({ month: '2026-11' });
    setState({ month: '2026-11', day: '2026-11-15' });
    setState({ tab: 'transactions' });
    expect(getState().day).toBe('2026-11-15');
  });
});

describe('drill-down filters', () => {
  it('start empty and reset with the rest of the state', () => {
    resetState();
    expect(getState().day).toBeNull();
    expect(getState().merchant).toBeNull();
    setState({ day: '2026-11-15', merchant: 'Cafe' });
    expect(getState()).toMatchObject({ day: '2026-11-15', merchant: 'Cafe' });
    resetState();
    expect(getState()).toMatchObject({ day: null, merchant: null });
  });
});

describe('home page state', () => {
  it('starts with no target, no ratings and no amount or weekday filter', () => {
    resetState();
    const s = getState();
    expect(s.targets).toEqual([]);
    expect(s.plans).toEqual([]);
    expect(s.ratings.size).toBe(0);
    expect(s.maxAmount).toBeNull();
    expect(s.weekday).toBeNull();
  });
  it('keeps the amount and weekday filters across month changes', () => {
    resetState();
    setState({ month: '2026-11', maxAmount: 50, weekday: 4 });
    setState({ month: '2026-10' });
    expect(getState()).toMatchObject({ maxAmount: 50, weekday: 4 });
  });
});
