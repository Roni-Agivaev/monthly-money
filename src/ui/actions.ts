import {
  fetchMerchantRules, fetchPlans, fetchRatings, fetchTargets, fetchTransactions, setMerchantRule, setRatingDb, upsertPlan, upsertTarget,
} from '../data/supabase';
import type { SavedPlan } from '../insights/plan';
import { getEpoch, getState, setState } from './store';

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function reload(): Promise<void> {
  const epoch = getEpoch();
  setState({ loading: true, error: null });
  try {
    const [tx, rules, targets, ratings, plans] = await Promise.all([
      fetchTransactions(), fetchMerchantRules(), fetchTargets(), fetchRatings(), fetchPlans()]);
    if (epoch !== getEpoch()) return;
    setState({ tx, rules, targets, ratings, plans, loading: false });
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

/** Saves a target that applies from `month` on; earlier months keep theirs. */
export async function saveTarget(month: string, amount: number): Promise<void> {
  const epoch = getEpoch();
  await upsertTarget(month, amount);
  if (epoch !== getEpoch()) return;
  setState({ targets: [...getState().targets.filter((t) => t.month_from !== month), { month_from: month, amount }] });
}

/** Rates a purchase at once, then saves; a failed save puts the old rating back and rethrows. */
export async function rate(txId: string, worth: boolean | null): Promise<void> {
  const epoch = getEpoch();
  const before = getState().ratings;
  const next = new Map(before);
  if (worth === null) next.delete(txId);
  else next.set(txId, worth);
  setState({ ratings: next });
  try {
    await setRatingDb(txId, worth);
  } catch (e) {
    if (epoch === getEpoch()) setState({ ratings: before });
    throw e;
  }
}

/** Saves next month's plan and makes its total that month's target. */
export async function savePlan(plan: SavedPlan): Promise<void> {
  const epoch = getEpoch();
  await upsertPlan(plan);
  await upsertTarget(plan.month, plan.total);
  if (epoch !== getEpoch()) return;
  const s = getState();
  setState({
    plans: [...s.plans.filter((p) => p.month !== plan.month), plan],
    targets: [...s.targets.filter((t) => t.month_from !== plan.month), { month_from: plan.month, amount: plan.total }],
  });
}
