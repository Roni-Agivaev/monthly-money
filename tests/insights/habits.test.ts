import { describe, expect, it } from 'vitest';
import { habits, smallPurchases, weekdays, weekOfMonth } from '../../src/insights/habits';
import { prepMonth } from '../../src/insights/prep';
import { historyTx } from '../helpers/history';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();
const EAT = 'Restaurants & cafés';
const d = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;

/** November 2026 (complete): Cafe 8×25, Bar 60+40+50, a refunded Bar 45, Pizza 2×30, Super 6×100 (Essentials). */
function nov() {
  return [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => tx({ date: d(n), merchant: 'Cafe', category: EAT, amount_ils: 25 })),
    tx({ date: d(10), merchant: 'Bar', category: EAT, amount_ils: 60 }),
    tx({ date: d(11), merchant: 'Bar', category: EAT, amount_ils: 40 }),
    tx({ date: d(12), merchant: 'Bar', category: EAT, amount_ils: 50 }),
    tx({ date: d(20), merchant: 'Bar', category: EAT, amount_ils: 45 }),
    tx({ date: d(21), merchant: 'Bar', category: EAT, amount_ils: -45 }),
    tx({ date: d(13), merchant: 'Pizza', category: EAT, amount_ils: 30 }),
    tx({ date: d(14), merchant: 'Pizza', category: EAT, amount_ils: 30 }),
    ...[15, 16, 17, 18, 19, 30].map((n) => tx({ date: d(n), merchant: 'Super', category: 'Groceries', amount_ils: 100 })),
  ];
}
const md = () => prepMonth(nov(), none, '2026-11');

describe('habits', () => {
  it('turns optional places visited 3+ times into yearly costs and a what-if', () => {
    expect(habits(md())).toEqual([
      { merchant: 'Cafe', visits: 8, total: 200, avg: 25, yearly: 2400, saving: 1300, per: 'week' },
      { merchant: 'Bar', visits: 3, total: 150, avg: 50, yearly: 1800, saving: 600, per: 'month' },
    ]);
  });
  it('keeps the top n', () => {
    expect(habits(md(), 1).map((h) => h.merchant)).toEqual(['Cafe']);
  });
});

describe('smallPurchases', () => {
  it('counts purchases under the limit and their share of the month', () => {
    expect(smallPurchases(md())).toEqual({
      count: 11, total: 300, share: 0.297,
      top: [{ merchant: 'Cafe', total: 200, count: 8 }, { merchant: 'Pizza', total: 60, count: 2 }, { merchant: 'Bar', total: 40, count: 1 }],
    });
  });
  it('leaves out subscriptions', () => {
    const rows = [tx({ date: d(3), merchant: 'Stream', category: 'Telecom', tx_type: 'הוראת קבע', amount_ils: 30 })];
    expect(smallPurchases(prepMonth(rows, none, '2026-11')).count).toBe(0);
  });
});

describe('weekdays', () => {
  it('averages purchases per weekday over the month and finds the busiest', () => {
    const w = weekdays(md());
    expect(w.days.map((r) => r.days)).toEqual([5, 5, 4, 4, 4, 4, 4]); // Nov 2026 starts on a Sunday
    // Sundays: Cafe 25 (1st), Cafe 25 (8th), Super 100 (15th)
    expect(w.days[0]).toEqual({ weekday: 0, total: 150, days: 5, avg: 30 });
    expect(w.busiest?.weekday).toBe(w.days.reduce((b, r) => (r.avg > b.avg ? r : b)).weekday);
  });
  it('leaves out big one-offs and installments, which say nothing about a weekly habit', () => {
    const rows = [
      ...nov(),
      tx({ date: d(1), merchant: 'TV', category: 'Electronics', amount_ils: 2400 }),
      tx({ date: d(8), merchant: 'Store', category: 'Home', amount_ils: 300, tx_type: 'תשלומים', notes: 'תשלום 2 מתוך 6' }),
    ];
    expect(weekdays(prepMonth(rows, none, '2026-11')).days[0]).toEqual({ weekday: 0, total: 150, days: 5, avg: 30 });
  });
  it('counts only days up to the last posted day of a partial latest month', () => {
    const w = weekdays(prepMonth([tx({ date: d(10), merchant: 'A', category: EAT, amount_ils: 70 })], none, '2026-11'));
    expect(w.days.reduce((s, r) => s + r.days, 0)).toBe(10);
    expect(w.busiest).toEqual({ weekday: 2, total: 70, days: 2, avg: 35 });
  });
});

describe('weekOfMonth', () => {
  it('needs three complete months', () => {
    expect(weekOfMonth(nov(), none)).toBeNull();
  });
  it('averages spend per day in each week of the month across complete months', () => {
    const out = weekOfMonth(historyTx(), none)!; // Aug, Sep, Oct complete
    expect(out.map((b) => b.label)).toEqual(['1–7', '8–14', '15–21', '22+']);
    // 1–7: 100+300+200+50 = 650 over 21 days; 22+: nothing
    expect(out[0].perDay).toBe(30.95);
    expect(out[3].perDay).toBe(0);
  });
});
