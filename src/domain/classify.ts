import type { Group, MerchantRules, Transaction } from '../types';
import { ESSENTIALS } from './categories';

export const STANDING_ORDER = 'הוראת קבע';

export const KNOWN_SUBSCRIPTIONS: readonly string[] = [
  'netflix', 'spotify', 'anthropic', 'claude', 'playstation', 'apple.com/bill',
  'google one', 'youtube', 'disney', 'openai', 'chatgpt',
];

export function isSubscription(tx: Pick<Transaction, 'merchant' | 'tx_type' | 'notes'>, rules: MerchantRules): boolean {
  const override = rules.get(tx.merchant);
  if (override !== undefined) return override;
  if (tx.tx_type === STANDING_ORDER) return true;
  if (tx.notes?.trim().includes(STANDING_ORDER)) return true;
  const m = tx.merchant.toLowerCase();
  return KNOWN_SUBSCRIPTIONS.some((k) => m.includes(k));
}

export function groupOf(category: string, subscription: boolean): Group {
  if (subscription) return 'Recurring';
  return ESSENTIALS.includes(category) ? 'Essentials' : 'Optional';
}

export function recurringKind(category: string): 'Bill' | 'Subscription' {
  return ESSENTIALS.includes(category) ? 'Bill' : 'Subscription';
}

export const isUnmappedCategory = (t: Pick<Transaction, 'category' | 'category_he'>): boolean => /[֐-׿]/.test(t.category);
