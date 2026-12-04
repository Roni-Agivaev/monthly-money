import { isSubscription } from '../domain/classify';
import { dayLabel, ils2, money } from '../lib/format';
import type { Transaction } from '../types';
import { errorText, toggleSubscription } from './actions';
import { h, showDialog } from './dom';
import { getState } from './store';

export function openTxDetails(t: Transaction): void {
  const box = h('input', { type: 'checkbox', id: 'sub-toggle', checked: isSubscription(t, getState().rules) });
  const err = h('p', { class: 'error', role: 'alert' });
  box.addEventListener('change', async () => {
    box.disabled = true;
    err.textContent = '';
    try {
      await toggleSubscription(t.merchant, box.checked);
    } catch (e) {
      err.textContent = `Couldn't save: ${errorText(e)}`;
      box.checked = !box.checked;
    }
    box.disabled = false;
  });

  const row = (k: string, v: string) => h('div', { class: 'kv' }, h('dt', { class: 'muted' }, k), h('dd', {}, h('bdi', {}, v)));
  const amount = t.amount_ils === null ? `${money(t.original_amount, t.original_currency)} (pending)` : ils2(t.amount_ils);

  showDialog(h('dialog', { class: 'sheet' },
    h('h2', {}, h('bdi', {}, t.merchant)),
    h('dl', { class: 'details' },
      row('Date', dayLabel(t.date)),
      row('Amount', amount),
      t.original_currency !== '₪' && t.amount_ils !== null ? row('Original', money(t.original_amount, t.original_currency)) : null,
      row('Category', t.category_he && t.category_he !== t.category ? `${t.category} (${t.category_he})` : t.category),
      row('Card', `•••• ${t.card}`),
      row('Type', t.tx_type),
      t.billing_date ? row('Billed', dayLabel(t.billing_date)) : null,
      t.notes ? row('Notes', t.notes) : null),
    h('label', { class: 'toggle', for: 'sub-toggle' }, box, ' Subscription — applies to every charge from this business'),
    err,
    h('form', { method: 'dialog', class: 'actions' }, h('button', { class: 'btn' }, 'Close'))));
}
