import './transactions.css';
import * as d3 from 'd3';
import { txTypeLabel } from '../domain/categories';
import { isSubscription, isUnmappedCategory } from '../domain/classify';
import { prepMonth } from '../insights/prep';
import { dayLabel, ils, ils2, money } from '../lib/format';
import type { Transaction } from '../types';
import { errorText, toggleSubscription } from './actions';
import { h, showDialog } from './dom';
import { pendingIls } from './filterTx';
import { close, sparkle } from './icons';
import { getState } from './store';
import { worthDetails } from './worthCard';
import { merchantMonthAmount, merchantStats } from './txStats';

const monYear = d3.utcFormat('%b %Y');
const sentence = (m: string) => (/[.!?]$/.test(m.trim()) ? m.trim() : `${m.trim()}.`);

function headline(t: Transaction): HTMLElement {
  if (t.status !== 'pending') {
    return h('p', { class: `dt-amount num${t.status === 'refund' ? ' refund' : ''}` }, ils2(t.amount_ils ?? 0),
      t.status === 'refund' ? h('span', { class: 'badge badge-refund' }, 'refund') : null);
  }
  const { tx, rules } = getState();
  const est = pendingIls(tx, prepMonth(tx, rules, t.month)).get(t.id);
  return h('p', { class: 'dt-amount num pending' },
    est !== undefined ? `≈ ${ils(est)}` : money(t.original_amount, t.original_currency),
    h('span', { class: 'badge badge-muted' }, 'pending'));
}

function statsBlock(t: Transaction): HTMLElement | null {
  const st = merchantStats(getState().tx, t.merchant);
  if (!st) return null;
  const cell = (v: string, k: string) => h('div', {}, h('dt', { class: 'muted' }, k), h('dd', { class: 'num' }, v));
  return h('section', { class: 'mstats', 'aria-label': 'This business across all your data' },
    h('h3', {}, 'All your visits here'),
    h('dl', {},
      cell(st.visits.toLocaleString('en-US'), st.visits === 1 ? 'visit' : 'visits'),
      cell(ils(st.total), 'total'),
      st.visits > 1 ? cell(ils(st.average), 'on average') : null,
      cell(monYear(new Date(`${st.since}-01T00:00:00Z`)), 'since')));
}

export function openTxDetails(t: Transaction): void {
  const { tx, rules } = getState();
  const monthAmt = merchantMonthAmount(tx, t.merchant, t.month);
  const box = h('input', { type: 'checkbox', id: 'sub-toggle', checked: isSubscription(t, rules) });
  const impact = h('p', { class: 'impact muted', 'aria-live': 'polite' });
  const setImpact = () => {
    impact.textContent = !monthAmt ? ''
      : box.checked ? `Counts ${ils(monthAmt)} a month as recurring.`
        : `Tick it to count ${ils(monthAmt)} a month as recurring.`;
  };
  setImpact();
  const err = h('p', { class: 'error', role: 'alert' });
  box.addEventListener('change', async () => {
    box.disabled = true;
    err.textContent = '';
    setImpact();
    try {
      await toggleSubscription(t.merchant, box.checked);
    } catch (e) {
      err.textContent = `Couldn't save that, so nothing changed. ${sentence(errorText(e))}`;
      box.checked = !box.checked;
      setImpact();
    }
    box.disabled = false;
  });

  const row = (k: string, ...v: (Node | string | null)[]) => h('div', { class: 'kv' }, h('dt', { class: 'muted' }, k), h('dd', {}, ...v));
  const unmapped = isUnmappedCategory(t);
  const type = txTypeLabel(t.tx_type);

  const dlg: HTMLDialogElement = h('dialog', { class: 'sheet', 'aria-labelledby': 'dt-title' },
    h('div', { class: 'sheet-head' },
      h('h2', { id: 'dt-title', class: 'sheet-title' }, h('bdi', {}, t.merchant)),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => dlg.close() }, close())),
    headline(t),
    h('dl', { class: 'details' },
      row('Date', dayLabel(t.date)),
      t.original_currency !== '₪' && t.amount_ils !== null ? row('Original', money(t.original_amount, t.original_currency)) : null,
      row('Category', h('bdi', {}, t.category),
        t.category_he && t.category_he !== t.category && !unmapped ? h('span', { class: 'muted' }, ' · ', h('bdi', {}, t.category_he)) : null),
      unmapped ? row('', h('span', { class: 'badge badge-new' }, sparkle(), 'New category from your card company')) : null,
      row('Card', `•••• ${t.card}`),
      row('Type', h('bdi', {}, type), type !== t.tx_type ? h('span', { class: 'muted' }, ' · ', h('bdi', {}, t.tx_type)) : null),
      t.billing_date ? row('Billed', dayLabel(t.billing_date)) : null,
      t.notes ? row('Notes', h('bdi', {}, t.notes)) : null),
    statsBlock(t),
    t.status === 'charged' ? worthDetails(t.id, () => getState().ratings) : null,
    h('div', { class: 'subtoggle' },
      h('label', { class: 'toggle', for: 'sub-toggle' }, box, h('span', {}, 'Subscription', h('span', { class: 'muted' }, ' · every charge from this business'))),
      impact),
    err,
    h('form', { method: 'dialog', class: 'actions' }, h('button', { class: 'btn' }, 'Close')));
  showDialog(dlg);
}
