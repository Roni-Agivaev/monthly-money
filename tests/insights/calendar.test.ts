import { describe, expect, it } from 'vitest';
import { calendar, records } from '../../src/insights/calendar';
import { prepMonth } from '../../src/insights/prep';
import { historyTx } from '../helpers/history';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();
const md = (month: string) => prepMonth(historyTx(), none, month);

describe('calendar', () => {
  it('lays out every day, marking days after the last data day as future', () => {
    const c = calendar(md('2026-11'));
    expect(c.days).toHaveLength(30);
    expect(c.days[0]).toEqual({ date: '2026-11-01', day: 1, weekday: 0, total: 0, count: 0, future: false });
    expect(c.days[9]).toMatchObject({ day: 10, total: 30, count: 1, future: false });
    expect(c.days.filter((d) => d.future).map((d) => d.day)).toEqual(Array.from({ length: 20 }, (_, i) => i + 11));
  });
  it('counts no-spend days and streaks, ignoring future days', () => {
    const c = calendar(md('2026-11'));
    expect(c.noSpendDays).toBe(7);
    expect(c.longestNoSpend).toEqual({ length: 6, from: '2026-11-03', to: '2026-11-08' });
    expect(c.longestNoEatingOut).toBe(9);
    expect(c.busiest).toMatchObject({ date: '2026-11-02', total: 150 });
  });
  it('has no future days in a past month', () => {
    const c = calendar(md('2026-08'));
    expect(c.days.some((d) => d.future)).toBe(false);
    expect(c.longestNoSpend).toEqual({ length: 21, from: '2026-08-11', to: '2026-08-31' });
  });
  it('is empty without data', () => {
    expect(calendar(prepMonth([], none))).toEqual({
      days: [], noSpendDays: 0, longestNoSpend: { length: 0, from: null, to: null }, longestNoEatingOut: 0, busiest: null,
    });
  });
});

describe('records', () => {
  const byKey = (month: string) => new Map(records(historyTx(), none, month).map((r) => [r.key, r]));

  it('finds month records among complete months and flags ones set this month', () => {
    const r = byKey('2026-10');
    expect(r.get('lowest-month')).toMatchObject({ value: '₪200', month: '2026-08', isNew: false });
    expect(r.get('highest-month')).toMatchObject({ value: '₪2,350', month: '2026-10', isNew: true });
    expect(r.get('cheapest-groceries')).toMatchObject({ value: '₪100', month: '2026-08', isNew: false });
    expect(r.get('lowest-eating-out')).toMatchObject({ value: '₪50', month: '2026-08', isNew: false });
  });
  it('finds the biggest purchase and most visits, with the merchant name', () => {
    const r = byKey('2026-10');
    expect(r.get('biggest-purchase')).toMatchObject({ value: '₪2,000', name: 'TV Store', month: '2026-10', isNew: true });
    expect(r.get('biggest-purchase')!.detail).toContain('TV Store');
    expect(r.get('most-visits')).toMatchObject({ value: '2 visits', name: 'Cafe', month: '2026-10', isNew: true });
  });
  it('finds the longest no-spend streak in any month', () => {
    expect(byKey('2026-11').get('longest-no-spend')).toMatchObject({ value: '21 days', month: '2026-08', isNew: false });
  });
  it('adds the year to the streak dates when they are not from the current year', () => {
    const streak = (today: string) => records(historyTx(), none, '2026-11', new Date(today)).find((r) => r.key === 'longest-no-spend')!.detail;
    expect(streak('2026-12-04')).toBe('11 Aug – 31 Aug');
    expect(streak('2027-01-04')).toBe('11 Aug – 31 Aug 2026');
  });
  it('breaks ties by the earliest date whatever the input order', () => {
    const a = tx({ date: '2026-09-05', merchant: 'Early', amount_ils: 500 });
    const b = tx({ date: '2026-10-05', merchant: 'Late', amount_ils: 500 });
    const filler = tx({ date: '2026-10-30', merchant: 'Super', category: 'Groceries', amount_ils: 1 });
    for (const t of [[a, b, filler], [filler, b, a]]) {
      expect(records(t, none, '2026-10').find((r) => r.key === 'biggest-purchase')).toMatchObject({ name: 'Early', month: '2026-09' });
    }
  });
  it('ignores months with no rows in the category for the cheapest-groceries and lowest-eating-out records', () => {
    const t = [
      tx({ date: '2026-08-02', merchant: 'Super', category: 'Groceries', amount_ils: 100 }),
      tx({ date: '2026-09-03', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 50 }),
      tx({ date: '2026-10-30', merchant: 'Super', category: 'Groceries', amount_ils: 300 }),
      tx({ date: '2026-10-30', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 80 }),
    ];
    const r = new Map(records(t, none, '2026-10').map((x) => [x.key, x]));
    expect(r.get('cheapest-groceries')).toMatchObject({ value: '₪100', month: '2026-08' });
    expect(r.get('lowest-eating-out')).toMatchObject({ value: '₪50', month: '2026-09' });
  });
  it('flags nothing as new with a single month of data', () => {
    const one = historyTx().filter((t) => t.month === '2026-10');
    expect(records(one, none, '2026-10').filter((r) => r.isNew)).toEqual([]);
  });
  it('flags a record as new only when it beats a value from an earlier month', () => {
    const r = byKey('2026-08');
    expect(r.get('lowest-month')).toMatchObject({ month: '2026-08', isNew: false });
    expect(r.get('longest-no-spend')).toMatchObject({ month: '2026-08', isNew: false });
  });
  it('has no records without data', () => {
    expect(records([], none, '2026-11')).toEqual([]);
  });
});
