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
    expect(f.everyday).toEqual([
      { category: 'Groceries', group: 'Essentials', usual: 1000 },
      { category: EAT, group: 'Optional', usual: 500 },
      { category: 'Fuel & energy', group: 'Essentials', usual: 200 },
    ]);
    expect(f.everydayTotal).toBe(1700);
    expect(f.buffer).toBe(800);
    expect(f.usualMonth).toBe(2105);
  });
  it('rests on the latest month alone when no month is complete', () => {
    const f = forecast([tx({ date: '2026-11-10', merchant: 'Cafe', category: EAT, amount_ils: 90 })], none)!;
    expect(f.month).toBe('2026-12');
    expect(f.basedOn).toEqual(['2026-11']);
    expect(f.everyday).toEqual([{ category: EAT, group: 'Optional', usual: 90 }]);
    expect(f.buffer).toBe(0);
  });
  it('is null without data', () => {
    expect(forecast([], none)).toBeNull();
  });
});

describe('planTotal', () => {
  it('adds fixed, everyday with pot caps, extras and the buffer', () => {
    const f = forecast(history(), none)!;
    const p = planTotal(f, { pots: [{ category: EAT, cap: 450 }], extras: [{ name: 'Gift', amount: 200 }], buffer: 800 });
    expect(p.total).toBe(3005);
    expect(p.everyday.find((l) => l.category === EAT)).toEqual({ category: EAT, group: 'Optional', usual: 500, planned: 450, pot: true });
  });
  it('keeps a pot whose category is no longer in the forecast', () => {
    const f = forecast(history(), none)!;
    const p = planTotal(f, { pots: [{ category: 'Fashion', cap: 300 }], extras: [], buffer: 0 });
    expect(p.total).toBe(355 + 1700 + 300);
    expect(p.everyday.at(-1)).toEqual({ category: 'Fashion', group: 'Optional', usual: 0, planned: 300, pot: true });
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
    const plan = { month: '2026-11', pots: [{ category: EAT, cap: 450 }], extras: [{ name: 'Gift', amount: 200 }], buffer: 800, total: 3005 };
    expect(planReview(prepMonth(nov, none, '2026-11'), plan)).toEqual({
      planned: 3005, spent: 1255, pots: [{ category: EAT, cap: 450, spent: 500 }], extras: [{ name: 'Gift', amount: 200 }],
    });
  });
});
