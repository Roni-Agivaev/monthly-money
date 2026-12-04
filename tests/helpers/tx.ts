import type { Transaction } from '../../src/types';

let n = 0;

export function tx(p: Partial<Transaction> & Pick<Transaction, 'date' | 'merchant' | 'amount_ils'>): Transaction {
  const status = p.status ?? (p.amount_ils === null ? 'pending' : p.amount_ils < 0 ? 'refund' : 'charged');
  return {
    id: `t${n++}`,
    month: p.date.slice(0, 7),
    billing_date: null,
    category: 'Other',
    category_he: '',
    card: '1111',
    tx_type: 'רגילה',
    original_amount: p.amount_ils ?? 0,
    original_currency: '₪',
    notes: null,
    ...p,
    status,
  };
}

/**
 * October: ₪150. November: posted ₪1,049.90 —
 * Optional ₪620, Recurring ₪169.90 (Insure + Netflix), Essentials ₪260; one pending $20.
 */
export function sampleTx(): Transaction[] {
  return [
    tx({ date: '2026-10-05', merchant: 'Super', category: 'Groceries', amount_ils: 100 }),
    tx({ date: '2026-10-06', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 50 }),
    tx({ date: '2026-11-01', merchant: 'Super', category: 'Groceries', amount_ils: 200 }),
    tx({ date: '2026-11-01', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 40 }),
    tx({ date: '2026-11-03', merchant: 'Gym', category: 'Leisure & sport', amount_ils: 420 }),
    tx({ date: '2026-11-05', merchant: 'Wash', category: 'Transport & car', amount_ils: 30 }),
    tx({ date: '2026-11-05', merchant: 'Wash', category: 'Transport & car', amount_ils: 30 }),
    tx({ date: '2026-11-10', merchant: 'Bar', category: 'Restaurants & cafés', amount_ils: 60 }),
    tx({ date: '2026-11-15', merchant: 'Insure', category: 'Insurance', tx_type: 'הוראת קבע', amount_ils: 100 }),
    tx({ date: '2026-11-20', merchant: 'Shop', category: 'Home', amount_ils: 60 }),
    tx({ date: '2026-11-21', merchant: 'Shop', category: 'Home', amount_ils: 40 }),
    tx({ date: '2026-11-09', merchant: 'NETFLIX.COM SOMECITY XX', category: 'Telecom', card: '2222', amount_ils: 69.9 }),
    tx({ date: '2026-11-14', merchant: 'FOODAPP FOODAPP XX', category: 'Restaurants & cafés', amount_ils: 29 }),
    tx({ date: '2026-11-16', merchant: 'FOODAPP FOODAPP XX', category: 'Restaurants & cafés', amount_ils: -29 }),
    tx({ date: '2026-11-29', merchant: 'SPOTIFY* MADEUP PLAN', category: 'Electronics', amount_ils: null, original_amount: 20, original_currency: '$' }),
  ];
}
