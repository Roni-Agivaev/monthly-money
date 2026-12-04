import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import { installments, installmentsAhead, pendingEstimate, recurring } from '../../src/insights/recurring';
import { tx } from '../helpers/tx';

const none = new Map<string, boolean>();

describe('recurring', () => {
  const data = () => [
    tx({ date: '2026-09-09', merchant: 'NETFLIX.COM', category: 'Telecom', amount_ils: 50 }),
    tx({ date: '2026-10-09', merchant: 'NETFLIX.COM', category: 'Telecom', amount_ils: 50 }),
    tx({ date: '2026-10-01', merchant: 'Insure', category: 'Insurance', notes: 'הוראת קבע', amount_ils: 120 }),
    tx({ date: '2026-10-03', merchant: 'Gym', category: 'Leisure & sport', tx_type: 'הוראת קבע', amount_ils: 200 }),
    tx({ date: '2026-11-03', merchant: 'Gym', category: 'Leisure & sport', tx_type: 'הוראת קבע', amount_ils: 200 }),
    tx({ date: '2026-11-09', merchant: 'NETFLIX.COM', category: 'Telecom', amount_ils: 55 }),
    tx({ date: '2026-11-12', merchant: 'CLAUDE.AI', category: 'Electronics', amount_ils: 70 }),
    tx({ date: '2026-11-20', merchant: 'SPOTIFY', category: 'Electronics', amount_ils: null, original_amount: 10, original_currency: '$' }),
  ];

  it('lists active, new, due and pending charges (partial month) with price changes', () => {
    expect(recurring(data(), none, '2026-11')).toEqual([
      { merchant: 'Gym', kind: 'Subscription', state: 'active', amount: 200, prevAmount: 200, priceChange: null, yearly: 2400, original: null },
      { merchant: 'NETFLIX.COM', kind: 'Subscription', state: 'active', amount: 55, prevAmount: 50, priceChange: 5, yearly: 660, original: null },
      { merchant: 'CLAUDE.AI', kind: 'Subscription', state: 'new', amount: 70, prevAmount: null, priceChange: null, yearly: 840, original: null },
      { merchant: 'Insure', kind: 'Bill', state: 'due', amount: null, prevAmount: 120, priceChange: null, yearly: null, original: null },
      { merchant: 'SPOTIFY', kind: 'Subscription', state: 'pending', amount: null, prevAmount: null, priceChange: null, yearly: null, original: '$10' },
    ]);
  });
  const complete = () => [...data(), tx({ date: '2026-11-29', merchant: 'Super', category: 'Groceries', amount_ils: 10 })];
  const stateOf = (t: ReturnType<typeof data>, merchant: string, month = '2026-11') => recurring(t, none, month).find((r) => r.merchant === merchant);
  const gym = (date: string, amount_ils: number) => tx({ date, merchant: 'Gym', category: 'Leisure & sport', tx_type: 'הוראת קבע', amount_ils });

  it('marks a charge missing from a complete month as stopped', () => {
    expect(stateOf(complete(), 'Insure')).toMatchObject({ state: 'stopped', amount: null, prevAmount: 120 });
  });
  it('does not call a refund-only merchant stopped', () => {
    const t = [gym('2026-10-03', 200), gym('2026-11-10', -50), tx({ date: '2026-11-29', merchant: 'Super', category: 'Groceries', amount_ils: 10 })];
    expect(stateOf(t, 'Gym')).toMatchObject({ state: 'active', amount: null, prevAmount: 200 });
  });
  it('does not call a charge paired with a refund stopped', () => {
    const t = [gym('2026-10-03', 210), gym('2026-11-03', 200), gym('2026-11-05', -200),
      tx({ date: '2026-11-29', merchant: 'Super', category: 'Groceries', amount_ils: 10 })];
    expect(stateOf(t, 'Gym')).toMatchObject({ state: 'active', amount: null, prevAmount: 210 });
  });
  it('ignores a charge paired with a refund last month', () => {
    const t = [gym('2026-10-03', 200), gym('2026-10-05', -200), gym('2026-11-03', 200)];
    expect(stateOf(t, 'Gym')).toMatchObject({ state: 'new', amount: 200, prevAmount: null });
  });
  it('counts a merchant that was only pending before as new when first charged', () => {
    const t = [
      tx({ date: '2026-10-20', merchant: 'CLAUDE.AI', category: 'Electronics', amount_ils: null, original_amount: 10, original_currency: '$' }),
      tx({ date: '2026-11-12', merchant: 'CLAUDE.AI', category: 'Electronics', amount_ils: 70 }),
    ];
    expect(stateOf(t, 'CLAUDE.AI')).toMatchObject({ state: 'new', amount: 70, prevAmount: null });
  });
  it('never marks new in the first saved month', () => {
    expect(stateOf(data(), 'NETFLIX.COM', '2026-09')).toMatchObject({ state: 'active', amount: 50 });
  });
  it('takes the kind from the latest row by date', () => {
    const t = [
      tx({ date: '2026-11-03', merchant: 'Gym', category: 'Leisure & sport', tx_type: 'הוראת קבע', amount_ils: 200 }),
      tx({ date: '2026-10-03', merchant: 'Gym', category: 'Insurance', tx_type: 'הוראת קבע', amount_ils: 200 }),
    ];
    expect(stateOf(t, 'Gym')!.kind).toBe('Subscription');
  });
  it('compares with the previous saved month when a month is missing', () => {
    const t = [
      tx({ date: '2026-09-09', merchant: 'NETFLIX.COM', category: 'Telecom', amount_ils: 50 }),
      tx({ date: '2026-11-09', merchant: 'NETFLIX.COM', category: 'Telecom', amount_ils: 55 }),
    ];
    expect(stateOf(t, 'NETFLIX.COM')).toMatchObject({ state: 'active', prevAmount: 50, priceChange: 5 });
  });
  it('reports a negative price change', () => {
    const t = data().map((r) => (r.merchant === 'NETFLIX.COM' && r.month === '2026-11' ? { ...r, amount_ils: 40 } : r));
    expect(stateOf(t, 'NETFLIX.COM')!.priceChange).toBe(-10);
  });
  it('reports a change of exactly half a shekel but not just below it', () => {
    const set = (a: number) => data().map((r) => (r.merchant === 'NETFLIX.COM' && r.month === '2026-11' ? { ...r, amount_ils: a } : r));
    expect(stateOf(set(50.5), 'NETFLIX.COM')!.priceChange).toBe(0.5);
    expect(stateOf(set(50.49), 'NETFLIX.COM')!.priceChange).toBeNull();
  });
  it('ignores price changes under half a shekel', () => {
    const t = data().map((r) => (r.merchant === 'NETFLIX.COM' && r.month === '2026-11' ? { ...r, amount_ils: 50.3 } : r));
    expect(recurring(t, none, '2026-11').find((r) => r.merchant === 'NETFLIX.COM')!.priceChange).toBeNull();
  });
});

describe('installments', () => {
  const data = () => [
    tx({ date: '2026-10-05', merchant: 'Sofa', tx_type: 'תשלומים', notes: 'תשלום 2 מתוך 10', amount_ils: 500 }),
    tx({ date: '2026-11-05', merchant: 'Sofa', tx_type: 'תשלומים', notes: 'תשלום 3 מתוך 10', amount_ils: 500 }),
    tx({ date: '2026-11-01', merchant: 'Phone', tx_type: 'תשלומים', notes: '1/12', amount_ils: 100 }),
    tx({ date: '2026-11-20', merchant: 'Phone', tx_type: 'תשלומים', notes: '2 / 12', amount_ils: 100 }),
    tx({ date: '2026-11-07', merchant: 'Bike', tx_type: 'תשלומים', notes: 'תשלום 6 מתוך 6', amount_ils: 300 }),
    tx({ date: '2026-11-08', merchant: 'Thing', tx_type: 'רגילה', notes: '1/3', amount_ils: 90 }),
    tx({ date: '2026-11-09', merchant: 'Desk', tx_type: 'תשלום 1 מתוך 2', amount_ils: 40 }),
  ];

  it('parses payment numbers, keeps the latest row per plan and drops finished ones', () => {
    expect(installments(data(), '2026-11')).toEqual([
      { merchant: 'Sofa', paymentNo: 3, of: 10, amount: 500, remaining: 7, owed: 3500, endsMonth: '2027-06' },
      { merchant: 'Phone', paymentNo: 2, of: 12, amount: 100, remaining: 10, owed: 1000, endsMonth: '2027-09' },
      { merchant: 'Desk', paymentNo: 1, of: 2, amount: 40, remaining: 1, owed: 40, endsMonth: '2026-12' },
    ]);
  });
  it('is empty when nothing matches', () => {
    expect(installments(data(), '2026-09')).toEqual([]);
  });
  it("falls back to last month's row when this month's payment has not posted in a partial month", () => {
    const t = [
      tx({ date: '2026-10-05', merchant: 'Sofa', tx_type: 'תשלומים', notes: 'תשלום 2 מתוך 10', amount_ils: 500 }),
      tx({ date: '2026-10-28', merchant: 'Super', category: 'Groceries', amount_ils: 10 }),
      tx({ date: '2026-11-03', merchant: 'Desk', tx_type: 'תשלום 1 מתוך 2', amount_ils: 40 }),
    ];
    expect(installments(t, '2026-11')).toEqual([
      { merchant: 'Sofa', paymentNo: 2, of: 10, amount: 500, remaining: 8, owed: 4000, endsMonth: '2027-06' },
      { merchant: 'Desk', paymentNo: 1, of: 2, amount: 40, remaining: 1, owed: 40, endsMonth: '2026-12' },
    ]);
    const ahead = installmentsAhead(installments(t, '2026-11'));
    expect(ahead[0]).toEqual({ month: '2026-12', total: 540 });
    expect(ahead[6]).toEqual({ month: '2027-06', total: 500 });
    expect(ahead[7]).toEqual({ month: '2027-07', total: 0 });
    // A complete month does not fall back: the plan really did not charge.
    const done = [...t, tx({ date: '2026-11-29', merchant: 'Super', category: 'Groceries', amount_ils: 10 })];
    expect(installments(done, '2026-11').map((x) => x.merchant)).toEqual(['Desk']);
  });
  it('projects the next 12 months of payments', () => {
    const ahead = installmentsAhead(installments(data(), '2026-11'));
    expect(ahead).toHaveLength(12);
    expect(ahead[0]).toEqual({ month: '2026-12', total: 640 });
    expect(ahead[1]).toEqual({ month: '2027-01', total: 600 });
    expect(ahead[6]).toEqual({ month: '2027-06', total: 600 });
    expect(ahead[7]).toEqual({ month: '2027-07', total: 100 });
    expect(ahead[11]).toEqual({ month: '2027-11', total: 0 });
    expect(installmentsAhead([])).toEqual([]);
  });
});

describe('pendingEstimate', () => {
  it('estimates pending charges with the latest rate from your own posted rows', () => {
    const t = [
      tx({ date: '2026-09-01', merchant: 'A', amount_ils: 35, original_amount: 10, original_currency: '$' }),
      tx({ date: '2026-10-01', merchant: 'B', amount_ils: 74, original_amount: 20, original_currency: '$' }),
      tx({ date: '2026-11-20', merchant: 'SPOTIFY', amount_ils: null, original_amount: 10, original_currency: '$' }),
      tx({ date: '2026-11-21', merchant: 'Hotel', amount_ils: null, original_amount: 5, original_currency: '€' }),
      tx({ date: '2026-11-02', merchant: 'Super', amount_ils: 10 }),
    ];
    expect(pendingEstimate(t, prepMonth(t, none, '2026-11'))).toEqual({
      items: [
        { merchant: 'SPOTIFY', amount: 10, currency: '$', ils: 37 },
        { merchant: 'Hotel', amount: 5, currency: '€', ils: null },
      ],
      totalIls: 37,
    });
  });
  it('has no total when no rate is known', () => {
    const t = [tx({ date: '2026-11-21', merchant: 'Hotel', amount_ils: null, original_amount: 5, original_currency: '€' })];
    expect(pendingEstimate(t, prepMonth(t, none, '2026-11'))).toEqual({
      items: [{ merchant: 'Hotel', amount: 5, currency: '€', ils: null }], totalIls: null,
    });
  });
});
