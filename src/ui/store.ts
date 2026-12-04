import type { MerchantRules, Transaction } from '../types';

export type Tab = 'overview' | 'insights' | 'transactions';

export interface State {
  tx: Transaction[];
  rules: MerchantRules;
  month: string | null; // null = latest
  tab: Tab;
  category: string | null;
  card: string | null;
  day: string | null; // YYYY-MM-DD drill-down
  merchant: string | null; // exact merchant drill-down
  query: string;
  sort: 'date' | 'amount';
  loading: boolean;
  error: string | null;
}

const initial = (): State => ({
  tx: [], rules: new Map(), month: null, tab: 'overview', category: null, card: null,
  day: null, merchant: null, query: '', sort: 'date', loading: false, error: null,
});

let state = initial();
let epoch = 0;
const listeners = new Set<() => void>();

/** Increments on resetState(); async work captures it to detect a sign-out while in flight. */
export const getEpoch = (): number => epoch;

export const getState = (): State => state;

export function setState(patch: Partial<State>): void {
  // A day filter belongs to its month: a different month clears it.
  const monthChanged = 'month' in patch && patch.month !== state.month;
  state = { ...state, ...patch, ...(monthChanged && !('day' in patch) ? { day: null } : {}) };
  listeners.forEach((f) => f());
}

export function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function resetState(): void {
  state = initial();
  epoch++;
  listeners.clear();
}
