import type { Transaction } from '../../src/types';
import { tx } from './tx';

/**
 * Four months. Aug ₪200, Sep ₪400, Oct ₪2,350 (with a ₪2,000 TV), all complete.
 * Nov is the latest month and partial: ₪235 posted up to the 10th.
 */
export function historyTx(): Transaction[] {
  const netflix = (date: string, amount: number) =>
    tx({ date, merchant: 'NETFLIX.COM', category: 'Telecom', amount_ils: amount });
  return [
    tx({ date: '2026-08-02', merchant: 'Super', category: 'Groceries', amount_ils: 100 }),
    netflix('2026-08-09', 50),
    tx({ date: '2026-08-10', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 50 }),
    tx({ date: '2026-09-03', merchant: 'Super', category: 'Groceries', amount_ils: 300 }),
    netflix('2026-09-09', 50),
    tx({ date: '2026-09-12', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 50 }),
    tx({ date: '2026-10-05', merchant: 'Super', category: 'Groceries', amount_ils: 200 }),
    tx({ date: '2026-10-06', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 50 }),
    netflix('2026-10-09', 50),
    tx({ date: '2026-10-15', merchant: 'TV Store', category: 'Electronics', amount_ils: 2000 }),
    tx({ date: '2026-10-20', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 50 }),
    tx({ date: '2026-11-02', merchant: 'Super', category: 'Groceries', amount_ils: 150 }),
    netflix('2026-11-09', 55),
    tx({ date: '2026-11-10', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 30 }),
  ];
}
