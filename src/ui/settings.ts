import { toCsv } from '../data/csv';
import { signOut } from '../data/supabase';
import { isSubscription } from '../domain/classify';
import { errorText, toggleSubscription } from './actions';
import { h, showDialog } from './dom';
import { getState } from './store';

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

export function openSettings(): void {
  const { tx, rules } = getState();
  const merchants = [...new Set(tx.map((t) => t.merchant))].sort();
  const subscriptions = merchants.filter((m) => tx.some((t) => t.merchant === m && isSubscription(t, rules)));
  const err = h('p', { class: 'error', role: 'alert' });

  const list = subscriptions.length
    ? h('ul', { class: 'subs' }, ...subscriptions.map((m) => {
      const btn = h('button', { type: 'button', class: 'btn' }, 'Not a subscription');
      const li = h('li', {}, h('bdi', { class: 'n' }, m), btn);
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await toggleSubscription(m, false);
          li.remove();
        } catch (e) {
          err.textContent = `Couldn't save: ${errorText(e)}`;
          btn.disabled = false;
        }
      });
      return li;
    }))
    : h('p', { class: 'muted' }, 'No subscriptions found yet.');

  const dlg: HTMLDialogElement = h('dialog', { class: 'sheet' },
    h('h2', {}, 'Settings'),
    h('h3', { class: 'sub-h' }, 'Subscriptions'),
    h('p', { class: 'muted' }, 'To add one, open any of its transactions and tick “Subscription”.'),
    list, err,
    h('h3', { class: 'sub-h' }, 'Your data'),
    h('button', { type: 'button', class: 'btn', onclick: downloadCsv }, 'Download everything as CSV'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => signOutNow(dlg) }, 'Sign out'),
      h('button', { type: 'button', class: 'btn-main', onclick: () => dlg.close() }, 'Done')));
  showDialog(dlg);
}
