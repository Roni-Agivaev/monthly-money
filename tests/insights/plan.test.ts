import { describe, expect, it } from 'vitest';
import { forecast, planReview, planTotal, suggestCap } from '../../src/insights/plan';
import { prepMonth } from '../../src/insights/prep';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();
const EAT = 'Restaurants & cafés';
const SO = 'הוראת קבע';

/** Aug–Oct 2026, all complete. Groceries 900/1000/1050, Cafe 400/600/500, Netflix 50/50/55, a 6-payment ₪300 plan, a Sep TV. */
function history() {
  const months: [string, number, number, number, number][] = [['2026-08', 900, 400, 50, 1], ['2026-09', 1000, 600, 50, 2], ['2026-10', 1050, 500, 55, 3]];
  return months.flatMap(([m, groceries, cafe, netflix, k]) => [
    tx({ date: `${m}-05`, merchant: 'Super', category: 'Groceries', amount_ils: groceries }),
    tx({ date: `${m}-07`, merchant: 'Cafe', category: EAT, amount_ils: cafe }),
    tx({ date: `${m}-09`, merchant: 'NETFLIX', category: 'Telecom', tx_type: SO, amount_ils: netflix }),
    tx({ date: `${m}-12`, merchant: 'Store', category: 'Home', tx_type: 'תשלומים', notes: `תשלום ${k} מתוך 6`, amount_ils: 300 }),
    tx({ date: `${m}-30`, merchant: 'Fuel', category: 'Fuel & energy', amount_ils: 200 }),
    ...(m === '2026-09' ? [tx({ date: `${m}-15`, merchant: 'TV', category: 'Electronics', amount_ils: 2400 })] : []),
  ]);
}

describe('forecast', () => {
  it('plans the month after the latest, from fixed costs, usual everyday spending and a one-off buffer', () => {
    const f = forecast(history(), none)!;
    expect(f.month).toBe('2026-11');
    expect(f.latest).toBe('2026-10');
    expect(f.basedOn).toEqual(['2026-08', '2026-09', '2026-10']);
    expect(f.fixed).toEqual([
      { label: 'Store', kind: 'Installment', amount: 300, note: 'payment 4 of 6' },
      { label: 'NETFLIX', kind: 'Subscription', amount: 55, note: null },
    ]);
    expect(f.fixedTotal).toBe(355);
    // Recent months weigh more: (900·1 + 1000·2 + 1050·3) / 6.
    expect(f.everyday).toEqual([
      { category: 'Groceries', group: 'Essentials', usual: 1008, top: ['Super'] },
      { category: EAT, group: 'Optional', usual: 517, top: ['Cafe'] },
      { category: 'Fuel & energy', group: 'Essentials', usual: 200, top: ['Fuel'] },
    ]);
    expect(f.everydayTotal).toBe(1725);
    expect(f.occasional).toEqual([]);
    expect(f.oneOffMonthly).toBe(800);
    expect(f.buffer).toBe(800);
    expect(f.total).toBe(2880);
    expect(f.learned).toEqual({ checked: [], raise: 0, accuracy: null });
    expect(f.usualMonth).toBe(2105);
  });
  it('rests on the latest month alone when no month is complete', () => {
    const f = forecast([tx({ date: '2026-11-10', merchant: 'Cafe', category: EAT, amount_ils: 90 })], none)!;
    expect(f.month).toBe('2026-12');
    expect(f.basedOn).toEqual(['2026-11']);
    expect(f.everyday).toEqual([{ category: EAT, group: 'Optional', usual: 90, top: ['Cafe'] }]);
    expect(f.buffer).toBe(0);
  });
  it('puts categories you skip some months into the now-and-then buffer', () => {
    const f = forecast([...history(), tx({ date: '2026-08-20', merchant: 'ELAL', category: 'Flights & travel', amount_ils: 900 })], none)!;
    expect(f.everyday.map((l) => l.category)).not.toContain('Flights & travel');
    expect(f.occasional).toEqual([{ category: 'Flights & travel', monthly: 300, months: 1, top: ['ELAL'] }]);
    expect(f.occasionalTotal).toBe(300);
    expect(f.buffer).toBe(1100);
  });
  it('counts a subscription as fixed only when it is steady', () => {
    const f = forecast([
      ...history(),
      tx({ date: '2026-09-03', merchant: 'GOOGLE ONE US', category: 'Other', amount_ils: 74.9 }),
      tx({ date: '2026-10-03', merchant: 'GOOGLE ONE US', category: 'Other', amount_ils: -21.7, original_amount: -21.7, status: 'refund' }),
      tx({ date: '2026-09-04', merchant: 'APPLE.COM/BILL ITUNES', category: 'Other', amount_ils: 11.9 }),
      tx({ date: '2026-10-04', merchant: 'APPLE.COM/BILL ITUNES', category: 'Other', amount_ils: 69.9 }),
      tx({ date: '2026-08-06', merchant: 'APPLE.COM/BILL CORK', category: 'Other', amount_ils: 11.9 }),
      tx({ date: '2026-10-06', merchant: 'APPLE.COM/BILL CORK', category: 'Other', amount_ils: 11.9 }),
    ], none)!;
    expect(f.fixed.map((l) => l.label)).toEqual(['Store', 'NETFLIX', 'APPLE.COM/BILL CORK']);
    // The unsteady ones count as ordinary spending in their category.
    expect(f.everyday.find((l) => l.category === 'Other')).toBeUndefined();
    expect(f.occasional.find((l) => l.category === 'Other')).toEqual({ category: 'Other', monthly: 52, months: 2, top: ['APPLE.COM/BILL ITUNES', 'GOOGLE ONE US'] });
  });
  it('keeps a merchant you marked as a subscription', () => {
    const f = forecast([...history(), tx({ date: '2026-10-08', merchant: 'GYM', category: 'Leisure & sport', amount_ils: 120 })], new Map([['GYM', true]]))!;
    expect(f.fixed.map((l) => l.label)).toContain('GYM');
  });
  it('learns from finished plans: raises the buffer by the usual miss and reports accuracy', () => {
    const plans = [
      { month: '2026-09', pots: [], extras: [], buffer: 0, total: 2000, forecast: 2500 },
      { month: '2026-10', pots: [], extras: [], buffer: 0, total: 2000, forecast: null },
      { month: '2026-11', pots: [], extras: [], buffer: 0, total: 9000, forecast: 9000 },
    ];
    const f = forecast(history(), none, plans)!;
    expect(f.learned).toEqual({
      checked: [{ month: '2026-09', expected: 2500, actual: 4550 }, { month: '2026-10', expected: 2000, actual: 2105 }],
      raise: 1100,
      accuracy: 25,
    });
    expect(f.buffer).toBe(1900);
  });
  it('does not lower the buffer when you came in under plan', () => {
    const f = forecast(history(), none, [{ month: '2026-10', pots: [], extras: [], buffer: 0, total: 5000, forecast: 5000 }])!;
    expect(f.learned.raise).toBe(0);
    expect(f.learned.accuracy).toBeNull();
    expect(f.buffer).toBe(800);
  });
  it('is null without data', () => {
    expect(forecast([], none)).toBeNull();
  });
});

describe('planTotal', () => {
  it('adds fixed, everyday with pot caps, extras and the buffer', () => {
    const f = forecast(history(), none)!;
    const p = planTotal(f, { pots: [{ category: EAT, cap: 450 }], extras: [{ name: 'Gift', amount: 200 }], buffer: 800 });
    expect(p.total).toBe(355 + 1008 + 450 + 200 + 200 + 800);
    expect(p.everyday.find((l) => l.category === EAT)).toEqual({ category: EAT, group: 'Optional', usual: 517, top: ['Cafe'], planned: 450, pot: true });
  });
  it('keeps a pot whose category is no longer in the forecast', () => {
    const f = forecast(history(), none)!;
    const p = planTotal(f, { pots: [{ category: 'Fashion', cap: 300 }], extras: [], buffer: 0 });
    expect(p.total).toBe(355 + 1725 + 300);
    expect(p.everyday.at(-1)).toEqual({ category: 'Fashion', group: 'Optional', usual: 0, top: [], planned: 300, pot: true });
  });
});

describe('suggestCap', () => {
  it('suggests 10% under usual, to the nearest ₪10', () => {
    expect(suggestCap(500)).toBe(450);
    expect(suggestCap(333)).toBe(300);
  });
});

describe('planReview', () => {
  it('compares the month with the plan, pots without subscriptions or installments', () => {
    const nov = [
      tx({ date: '2026-11-02', merchant: 'Cafe', category: EAT, amount_ils: 300 }),
      tx({ date: '2026-11-04', merchant: 'Cafe', category: EAT, amount_ils: 200 }),
      tx({ date: '2026-11-05', merchant: 'Super', category: 'Groceries', amount_ils: 700 }),
      tx({ date: '2026-11-09', merchant: 'NETFLIX', category: 'Telecom', tx_type: SO, amount_ils: 55 }),
    ];
    const plan = { month: '2026-11', pots: [{ category: EAT, cap: 450 }], extras: [{ name: 'Gift', amount: 200, category: 'Groceries' }, { name: 'Old', amount: 50 }], buffer: 800, total: 3005 };
    expect(planReview(prepMonth(nov, none, '2026-11'), plan)).toEqual({
      planned: 3005, spent: 1255, pots: [{ category: EAT, cap: 450, spent: 500 }],
      extras: [{ name: 'Gift', amount: 200, category: 'Groceries', spent: 700 }, { name: 'Old', amount: 50, spent: null }],
    });
  });
});
