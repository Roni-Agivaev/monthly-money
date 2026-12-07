import { createClient } from '@supabase/supabase-js';
import { translateCategory } from '../domain/categories';
import type { PlanExtra, PlanPot, SavedPlan } from '../insights/plan';
import type { Target } from '../insights/target';
import type { MerchantRules, Transaction } from '../types';
import { AuthExpiredError, isAuthFailure, sessionError } from './authError';

export { AuthExpiredError };

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — copy .env.example to .env.local and fill them in.');
}

export const supabase = createClient(url, key);

const COLS = 'id,date,month,billing_date,merchant,category,category_he,card,tx_type,amount_ils,original_amount,original_currency,status,notes';
const PAGE = 1000;

function check(error: { message: string; code?: string } | null, status: number): void {
  if (!error) return;
  if (isAuthFailure(error, status)) throw new AuthExpiredError();
  throw new Error(error.message);
}

/** Reads the locally stored session (no network), so being offline never looks like an expired session. */
async function userId(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (!data.session) throw sessionError(error);
  return data.session.user.id;
}

/** Rows saved before a category got its English name still carry the Hebrew one: translate on the way in. */
const categoryOf = (r: Record<string, unknown>): string => {
  const category = r.category as string;
  return /[֐-׿]/.test(category) ? translateCategory(r.category_he as string) ?? category : category;
};

const fromDb = (r: Record<string, unknown>): Transaction => ({
  ...(r as unknown as Transaction),
  category: categoryOf(r),
  amount_ils: r.amount_ils === null ? null : Number(r.amount_ils),
  original_amount: Number(r.original_amount),
});

export function sendMagicLink(email: string) {
  return supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
  });
}

export function verifyEmailCode(email: string, token: string) {
  return supabase.auth.verifyOtp({ email, token, type: 'email' });
}

/** `local` clears only this device's session and works offline; use it after an expired session. */
export async function signOut(scope: 'global' | 'local' = 'global'): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope });
  if (error) throw error;
}

export async function fetchTransactions(): Promise<Transaction[]> {
  const all: Transaction[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error, status } = await supabase
      .from('transactions').select(COLS).order('date').order('id').range(from, from + PAGE - 1);
    check(error, status);
    const rows = (data ?? []) as Record<string, unknown>[];
    all.push(...rows.map(fromDb));
    if (rows.length < PAGE) return all;
  }
}

export async function upsertTransactions(rows: Transaction[]): Promise<void> {
  if (!rows.length) return;
  const user_id = await userId();
  const updated_at = new Date().toISOString();
  const { error, status } = await supabase
    .from('transactions')
    .upsert(rows.map((r) => ({ ...r, user_id, updated_at })), { onConflict: 'user_id,id' });
  check(error, status);
}

export async function fetchMerchantRules(): Promise<MerchantRules> {
  const { data, error, status } = await supabase.from('merchant_rules').select('merchant,subscription');
  check(error, status);
  return new Map((data ?? []).map((r) => [r.merchant as string, r.subscription as boolean]));
}

export async function setMerchantRule(merchant: string, subscription: boolean | null): Promise<void> {
  const user_id = await userId();
  const { error, status } = subscription === null
    ? await supabase.from('merchant_rules').delete().eq('merchant', merchant)
    : await supabase.from('merchant_rules').upsert({ user_id, merchant, subscription }, { onConflict: 'user_id,merchant' });
  check(error, status);
}

export async function fetchTargets(): Promise<Target[]> {
  const { data, error, status } = await supabase.from('targets').select('month_from,amount').order('month_from');
  check(error, status);
  return (data ?? []).map((r) => ({ month_from: r.month_from as string, amount: Number(r.amount) }));
}

export async function upsertTarget(month_from: string, amount: number): Promise<void> {
  const user_id = await userId();
  const { error, status } = await supabase.from('targets').upsert({ user_id, month_from, amount }, { onConflict: 'user_id,month_from' });
  check(error, status);
}

export async function fetchRatings(): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  for (let from = 0; ; from += PAGE) {
    const { data, error, status } = await supabase.from('ratings').select('tx_id,worth').order('tx_id').range(from, from + PAGE - 1);
    check(error, status);
    const rows = data ?? [];
    for (const r of rows) out.set(r.tx_id as string, r.worth as boolean);
    if (rows.length < PAGE) return out;
  }
}

/** null clears the rating. */
export async function setRatingDb(tx_id: string, worth: boolean | null): Promise<void> {
  const user_id = await userId();
  const { error, status } = worth === null
    ? await supabase.from('ratings').delete().eq('tx_id', tx_id)
    : await supabase.from('ratings').upsert({ user_id, tx_id, worth, updated_at: new Date().toISOString() }, { onConflict: 'user_id,tx_id' });
  check(error, status);
}

export async function fetchPlans(): Promise<SavedPlan[]> {
  const { data, error, status } = await supabase.from('plans').select('month,pots,extras,buffer,total,forecast').order('month');
  check(error, status);
  return (data ?? []).map((r) => ({
    month: r.month as string,
    pots: (r.pots as PlanPot[]).map((p) => ({ category: p.category, cap: Number(p.cap) })),
    extras: (r.extras as PlanExtra[]).map((e) => ({ name: e.name, amount: Number(e.amount), ...(e.category ? { category: e.category } : {}) })),
    buffer: Number(r.buffer),
    total: Number(r.total),
    forecast: r.forecast === null ? null : Number(r.forecast),
  }));
}

export async function upsertPlan(plan: SavedPlan): Promise<void> {
  const user_id = await userId();
  const { error, status } = await supabase.from('plans')
    .upsert({ user_id, ...plan, updated_at: new Date().toISOString() }, { onConflict: 'user_id,month' });
  check(error, status);
}
