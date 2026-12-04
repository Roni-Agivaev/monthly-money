import './transactions.css';
import { toCsv } from '../data/csv';
import { signOut } from '../data/supabase';
import { isSubscription, recurringKind } from '../domain/classify';
import { errorText, toggleSubscription } from './actions';
import { h, showDialog } from './dom';
import { close } from './icons';
import { getState } from './store';
import { dataSummary } from './txStats';

const UNDO_MS = 6000;
const sentence = (m: string) => (/[.!?]$/.test(m.trim()) ? m.trim() : `${m.trim()}.`);

async function signOutNow(dlg: HTMLDialogElement): Promise<void> {
  dlg.close();
  try {
    await signOut();
  } catch (e) {
    alert(`Couldn't sign out: ${errorText(e)}`);
  }
}

function downloadCsv(): void {
  const blob = new Blob([toCsv(getState().tx)], { type: 'text/csv;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = h('a', { href, download: `monthly-money-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** One subscription row: "Not a subscription" → "Removed · Undo" for 6 seconds → gone. */
function subRow(m: string): HTMLLIElement {
  const before = getState().rules.get(m) ?? null; // undo restores exactly this (null = back to automatic)
  const li = h('li', {});
  const name = h('bdi', { class: 'n' }, m);
  const status = h('span', { class: 'sub-status', role: 'status' });
  const err = h('p', { class: 'error sub-err', role: 'alert' });
  let timer = 0;

  const run = async (btn: HTMLButtonElement, action: () => Promise<void>, failed: string) => {
    btn.disabled = true;
    err.textContent = '';
    try {
      await action();
    } catch (e) {
      err.textContent = `${failed}, so nothing changed. ${sentence(errorText(e))}`;
      btn.disabled = false;
    }
  };

  const showActive = () => {
    li.className = '';
    const btn = h('button', { type: 'button', class: 'btn' }, 'Not a subscription');
    btn.addEventListener('click', () => run(btn, async () => {
      await toggleSubscription(m, false);
      showRemoved();
    }, `Couldn't remove it`));
    status.replaceChildren();
    li.replaceChildren(name, status, btn, err);
  };

  const showRemoved = () => {
    li.className = 'removed';
    const undo = h('button', { type: 'button', class: 'btn' }, 'Undo');
    undo.addEventListener('click', () => run(undo, async () => {
      clearTimeout(timer);
      await toggleSubscription(m, before);
      showActive();
    }, `Couldn't undo`));
    status.textContent = 'Removed';
    li.replaceChildren(name, status, undo, err);
    timer = window.setTimeout(() => { if (!err.textContent) li.remove(); }, UNDO_MS);
  };

  showActive();
  return li;
}

export function openSettings(): void {
  const { tx, rules } = getState();
  const merchants = [...new Set(tx.map((t) => t.merchant))].sort();
  const recurringMerchants = merchants.filter((m) => tx.some((t) => t.merchant === m && isSubscription(t, rules)));
  // Bills (essentials such as insurance) and subscriptions, by the category of each merchant's latest row.
  const kindOf = (m: string) => recurringKind(tx.filter((t) => t.merchant === m).reduce((a, b) => (b.date >= a.date ? b : a)).category);
  const group = (kind: 'Bill' | 'Subscription', title: string) => {
    const list = recurringMerchants.filter((m) => kindOf(m) === kind);
    return list.length ? h('div', { class: 'st-group' }, h('h4', {}, title), h('ul', { class: 'subs settings-subs' }, ...list.map(subRow))) : null;
  };
  const list = recurringMerchants.length
    ? h('div', {}, group('Bill', 'Bills'), group('Subscription', 'Subscriptions'))
    : h('p', { class: 'muted' }, 'No bills or subscriptions found yet.');

  const dlg: HTMLDialogElement = h('dialog', { class: 'sheet settings', 'aria-labelledby': 'st-title' },
    h('div', { class: 'sheet-head' },
      h('h2', { id: 'st-title', class: 'sheet-title' }, 'Settings'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dlg.close() }, close())),
    h('section', { class: 'st-block' },
      h('h3', {}, 'Bills & subscriptions'),
      h('p', { class: 'muted small' }, 'These count as recurring. To add one, open any of its transactions and tick “Subscription”.'),
      list),
    h('section', { class: 'st-block' },
      h('h3', {}, 'Your data'),
      h('p', {}, dataSummary(tx)),
      h('button', { type: 'button', class: 'btn', onclick: downloadCsv }, 'Download everything as CSV')),
    h('section', { class: 'st-block' },
      h('h3', {}, 'Account'),
      h('button', { type: 'button', class: 'btn', onclick: () => signOutNow(dlg) }, 'Sign out')),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn-main', onclick: () => dlg.close() }, 'Done')));
  showDialog(dlg);
}
