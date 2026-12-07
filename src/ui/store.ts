import type { SavedPlan } from '../insights/plan';
import type { Target } from '../insights/target';
import type { MerchantRules, Transaction } from '../types';

export type Tab = 'overview' | 'insights' | 'transactions' | 'plan';

export interface State {
  tx: Transaction[];
  rules: MerchantRules;
  month: string | null; // null = latest
  tab: Tab;
  category: string | null;
  card: string | null;
  day: string | null; // YYYY-MM-DD drill-down
  merchant: string | null; // exact merchant drill-down
  maxAmount: number | null; // only purchases under this ₪ amount
  weekday: number | null; // 0 = Sunday
  query: string;
  sort: 'date' | 'amount';
  targets: Target[];
  plans: SavedPlan[];
  ratings: Map<string, boolean>; // transaction id → worth it?
  loading: boolean;
  error: string | null;
}

const initial = (): State => ({
  tx: [], rules: new Map(), month: null, tab: 'overview', category: null, card: null,
  day: null, merchant: null, maxAmount: null, weekday: null, query: '', sort: 'date',
  targets: [], plans: [], ratings: new Map(), loading: false, error: null,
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
