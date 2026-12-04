import type { Transaction } from '../types';

export interface ImportPlan {
  toSave: Transaction[];
  newCount: number;
  unchangedCount: number;
  billedCount: number;
  updatedCount: number;
}

const FIELDS: (keyof Transaction)[] = [
  'date', 'billing_date', 'merchant', 'category', 'category_he', 'card', 'tx_type',
  'amount_ils', 'original_amount', 'original_currency', 'status', 'notes',
];

export function planImport(parsed: Transaction[], saved: Transaction[]): ImportPlan {
  const byId = new Map(saved.map((t) => [t.id, t]));
  const plan: ImportPlan = { toSave: [], newCount: 0, unchangedCount: 0, billedCount: 0, updatedCount: 0 };
  for (const t of parsed) {
    const old = byId.get(t.id);
    if (!old) {
      plan.newCount++;
      plan.toSave.push(t);
    } else if (t.status === 'pending' && old.status !== 'pending') {
      plan.unchangedCount++;
    } else if (old.status === 'pending' && t.status !== 'pending') {
      plan.billedCount++;
      plan.toSave.push(t);
    } else if (FIELDS.every((f) => old[f] === t[f])) {
      plan.unchangedCount++;
    } else {
      plan.updatedCount++;
      plan.toSave.push(t);
    }
  }
  return plan;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function describePlan(plan: ImportPlan, unknownCategories: string[]): string[] {
  const lines: string[] = [];
  if (plan.toSave.length === 0) lines.push('Nothing new to save — this file is already in.');
  else lines.push(count(plan.newCount, 'new transaction', 'new transactions'));
  if (plan.unchangedCount) lines.push(`${plan.unchangedCount} already saved`);
  if (plan.billedCount) lines.push(count(plan.billedCount, 'pending charge now billed', 'pending charges now billed'));
  if (plan.updatedCount) lines.push(`${plan.updatedCount} changed since last time`);
  if (unknownCategories.length) lines.push('Unknown categories (kept in Hebrew): ' + unknownCategories.join(', '));
  return lines;
}
