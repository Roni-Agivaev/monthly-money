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

  it('lists active, new, pending and stopped charges with price changes', () => {
    expect(recurring(data(), none, '2026-11')).toEqual([
      { merchant: 'Gym', kind: 'Subscription', state: 'active', amount: 200, prevAmount: 200, priceChange: null, yearly: 2400, original: null },
      { merchant: 'NETFLIX.COM', kind: 'Subscription', state: 'active', amount: 55, prevAmount: 50, priceChange: 5, yearly: 660, original: null },
      { merchant: 'CLAUDE.AI', kind: 'Subscription', state: 'new', amount: 70, prevAmount: null, priceChange: null, yearly: 840, original: null },
      { merchant: 'SPOTIFY', kind: 'Subscription', state: 'pending', amount: null, prevAmount: null, priceChange: null, yearly: null, original: '$10' },
      { merchant: 'Insure', kind: 'Bill', state: 'stopped', amount: null, prevAmount: 120, priceChange: null, yearly: null, original: null },
    ]);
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
