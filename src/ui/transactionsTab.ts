import { isSubscription } from '../domain/classify';
import type { MonthData } from '../insights/prep';
import { dayLabel, ils, ils2, money } from '../lib/format';
import { openTxDetails } from './details';
import { h } from './dom';
import { filterTransactions } from './filterTx';
import { setState, type State } from './store';

function picker(label: string, all: string, values: string[], current: string | null,
  onPick: (v: string | null) => void, fmt: (v: string) => string = (v) => v): HTMLSelectElement {
  return h('select', { class: 'select', 'aria-label': label, onchange: (e: Event) => onPick((e.target as HTMLSelectElement).value || null) },
    h('option', { value: '' }, all),
    ...values.map((v) => h('option', { value: v, selected: v === current }, fmt(v))));
}

export function renderTransactions(s: State, md: MonthData): HTMLElement {
  const monthTx = s.tx.filter((t) => t.month === md.month);
  const rows = filterTransactions(s.tx, { month: md.month, category: s.category, card: s.card, day: s.day, merchant: s.merchant, query: s.query, sort: s.sort });
  const total = rows.filter((t) => t.status !== 'pending').reduce((a, t) => a + (t.amount_ils ?? 0), 0);

  const tools = h('div', { class: 'tools' },
    h('input', { type: 'search', id: 'q', class: 'search', placeholder: 'Search a business', 'aria-label': 'Search a business', value: s.query,
      oninput: (e: Event) => setState({ query: (e.target as HTMLInputElement).value }) }),
    picker('Category', 'All categories', [...new Set(monthTx.map((t) => t.category))].sort(), s.category, (v) => setState({ category: v })),
    picker('Card', 'All cards', [...new Set(monthTx.map((t) => t.card))].sort(), s.card, (v) => setState({ card: v }), (c) => `•••• ${c}`),
    h('button', { type: 'button', class: 'btn', onclick: () => setState({ sort: s.sort === 'date' ? 'amount' : 'date' }) },
      s.sort === 'date' ? 'Sort: newest' : 'Sort: biggest'),
    s.category || s.card || s.day || s.merchant || s.query
      ? h('button', { type: 'button', class: 'btn', onclick: () => setState({ category: null, card: null, day: null, merchant: null, query: '' }) }, 'Clear filters')
      : null);

  const list = h('ul', { class: 'txlist' }, ...rows.map((t) => h('li', {},
    h('button', { type: 'button', class: `tx ${t.status}`, onclick: () => openTxDetails(t) },
      h('bdi', { class: 'tx-m' }, t.merchant),
      h('span', { class: 'tx-a num' }, t.amount_ils === null ? money(t.original_amount, t.original_currency) : ils2(t.amount_ils)),
      h('span', { class: 'tx-s muted' },
        `${dayLabel(t.date)} · `, h('bdi', {}, t.category),
        ` · •••• ${t.card}`
        + (t.status === 'pending' ? ' · pending' : '')
        + (t.status === 'refund' ? ' · refund' : '')
        + (isSubscription(t, s.rules) ? ' · subscription' : ''))))));

  return h('section', { class: 'card', id: 'transactions' }, h('h2', {}, 'Transactions'), tools,
    h('p', { class: 'muted', 'aria-live': 'polite' }, `${rows.length} transactions · ${ils(total)}`),
    rows.length ? list : h('p', { class: 'muted' }, 'No transactions match.'));
}
