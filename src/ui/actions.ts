import { fetchMerchantRules, fetchTransactions, setMerchantRule } from '../data/supabase';
import { getEpoch, getState, setState } from './store';

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function reload(): Promise<void> {
  const epoch = getEpoch();
  setState({ loading: true, error: null });
  try {
    const [tx, rules] = await Promise.all([fetchTransactions(), fetchMerchantRules()]);
    if (epoch !== getEpoch()) return;
    setState({ tx, rules, loading: false });
  } catch (e) {
    if (epoch !== getEpoch()) return;
    setState({ loading: false, error: `Couldn't load your transactions: ${errorText(e)}` });
  }
}

export async function toggleSubscription(merchant: string, value: boolean | null): Promise<void> {
  const epoch = getEpoch();
  await setMerchantRule(merchant, value);
  if (epoch !== getEpoch()) return;
  const rules = new Map(getState().rules);
  if (value === null) rules.delete(merchant);
  else rules.set(merchant, value);
  setState({ rules });
}
