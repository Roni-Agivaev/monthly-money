export type Status = 'charged' | 'refund' | 'pending';
export type Group = 'Optional' | 'Recurring' | 'Essentials';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD (transaction date)
  month: string; // YYYY-MM, from date
  billing_date: string | null; // YYYY-MM-DD
  merchant: string;
  category: string; // English, or Hebrew if unmapped
  category_he: string;
  card: string; // last 4 digits
  tx_type: string; // סוג עסקה as given
  amount_ils: number | null; // null while pending
  original_amount: number; // signed: negative for refunds
  original_currency: string;
  status: Status;
  notes: string | null;
}

/** merchant → user's subscription override */
export type MerchantRules = Map<string, boolean>;
