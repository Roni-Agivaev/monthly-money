import type { Transaction } from '../types';

export interface TxFilter {
  month: string | null;
  category: string | null;
  card: string | null;
  day: string | null;
  merchant: string | null;
  query: string;
  sort: 'date' | 'amount';
}

const size = (t: Transaction) => Math.abs(t.amount_ils ?? t.original_amount);

export function filterTransactions(tx: Transaction[], f: TxFilter): Transaction[] {
  const q = f.query.trim().toLowerCase();
  return tx
    .filter((t) => (!f.month || t.month === f.month)
      && (!f.category || t.category === f.category)
      && (!f.card || t.card === f.card)
      && (!f.day || t.date === f.day)
      && (!f.merchant || t.merchant === f.merchant)
      && (!q || t.merchant.toLowerCase().includes(q)))
    .sort((a, b) => (f.sort === 'amount' ? size(b) - size(a) : b.date.localeCompare(a.date)) || a.id.localeCompare(b.id));
}
