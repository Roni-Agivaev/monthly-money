import './transactions.css';
import * as d3 from 'd3';
import { isSubscription } from '../domain/classify';
import { toRows, type MonthData } from '../insights/prep';
import { dayLabel, ils, money } from '../lib/format';
import type { Transaction } from '../types';
import { openTxDetails } from './details';
import { h } from './dom';
import { filterTransactions, groupByDay, pendingIls, pickerValues } from './filterTx';
import { calendar, close } from './icons';
import { setState, type State } from './store';

const weekdayLabel = d3.utcFormat('%a %-d %b');
const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
const CLEARED: Partial<State> = { category: null, card: null, day: null, merchant: null, maxAmount: null, weekday: null, query: '' };
const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

/** Keeps sticky day headers just under the sticky app header, whatever its wrapped height. */
let topWatch: ResizeObserver | null = null;
function watchHeader(): void {
  const top = document.querySelector<HTMLElement>('header.top');
  if (!top || topWatch) return;
  topWatch = new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', `${top.offsetHeight}px`));
  topWatch.observe(top);
}

function picker(id: string, label: string, all: string, values: string[], current: string | null,
  onPick: (v: string | null) => void, fmt: (v: string) => string = (v) => v): HTMLSelectElement {
  return h('select', { id, class: 'select', 'aria-label': label, onchange: (e: Event) => onPick((e.target as HTMLSelectElement).value || null) },
    h('option', { value: '' }, all),
    ...values.map((v) => h('option', { value: v, selected: v === current }, fmt(v))));
}

function chip(label: string, content: (Node | string)[], clear: Partial<State>): HTMLButtonElement {
  return h('button', { type: 'button', class: 'fchip', 'aria-label': `Remove filter: ${label}`, onclick: () => setState(clear) },
    h('span', { class: 'fchip-t' }, ...content), close());
}

function chips(s: State): HTMLElement | null {
  const list: HTMLButtonElement[] = [];
  if (s.merchant) list.push(chip(s.merchant, [h('bdi', {}, s.merchant)], { merchant: null }));
  if (s.category) list.push(chip(s.category, [h('bdi', {}, s.category)], { category: null }));
  if (s.day) list.push(chip(dayLabel(s.day), [calendar(), weekdayLabel(at(s.day))], { day: null }));
  if (s.weekday !== null) list.push(chip(WEEKDAYS[s.weekday], [calendar(), WEEKDAYS[s.weekday]], { weekday: null }));
  if (s.maxAmount !== null) list.push(chip(`under ${ils(s.maxAmount)}`, [`under ${ils(s.maxAmount)}`], { maxAmount: null }));
  if (s.card) list.push(chip(`card ${s.card}`, [`•••• ${s.card}`], { card: null }));
  if (s.query.trim()) list.push(chip(`search ${s.query.trim()}`, [h('span', {}, '“', h('bdi', {}, s.query.trim()), '”')], { query: '' }));
  if (!list.length) return null;
  return h('div', { class: 'fchips', role: 'group', 'aria-label': 'Active filters' }, ...list,
    h('button', { type: 'button', class: 'linkish', onclick: () => setState(CLEARED) }, 'Clear all'));
}

function sortControl(s: State): HTMLElement {
  const opt = (sort: State['sort'], label: string) => h('button', {
    type: 'button', id: `sort-${sort}`, 'aria-pressed': String(s.sort === sort), onclick: () => setState({ sort }),
  }, label);
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Sort' }, opt('date', 'Newest'), opt('amount', 'Biggest'));
}

interface RowCtx { s: State; est: Map<string, number>; showCard: boolean; showDate: boolean }

function amountText(t: Transaction, est: Map<string, number>): string {
  if (t.status !== 'pending') return ils(t.amount_ils ?? 0);
  const e = est.get(t.id);
  return e !== undefined ? `≈ ${ils(e)}` : money(t.original_amount, t.original_currency);
}

function row(t: Transaction, c: RowCtx): HTMLLIElement {
  const bits: (Node | string)[] = [];
  if (c.showDate) bits.push(dayLabel(t.date), ' · ');
  bits.push(h('bdi', {}, t.category));
  if (c.showCard) bits.push(` · •••• ${t.card}`);
  const badges = [
    t.status === 'pending' ? h('span', { class: 'badge badge-muted' }, 'pending') : null,
    t.status === 'refund' ? h('span', { class: 'badge badge-refund' }, 'refund') : null,
    isSubscription(t, c.s.rules) ? h('span', { class: 'badge badge-kind' }, 'subscription') : null,
  ].filter((b): b is HTMLSpanElement => b !== null);
  return h('li', {},
    h('button', { type: 'button', class: `tx ${t.status}`, onclick: () => openTxDetails(t) },
      h('bdi', { class: 'tx-m' }, t.merchant),
      h('span', { class: 'tx-a num' }, amountText(t, c.est)),
      h('span', { class: 'tx-s' }, h('span', { class: 'tx-meta muted' }, ...bits), ...badges)));
}

/** "34 purchases · ₪5,810": like the Overview, a charge cancelled by its refund is not a purchase. */
function countLine(rows: Transaction[], paired: Set<string>): string {
  const n = (st: Transaction['status']) => rows.filter((t) => t.status === st).length;
  const bought = rows.filter((t) => t.status === 'charged' && !paired.has(t.id)).length;
  const total = rows.filter((t) => t.status !== 'pending').reduce((a, t) => a + (t.amount_ils ?? 0), 0);
  const parts = [plural(bought, 'purchase'), ils(total)];
  if (n('refund')) parts.push(plural(n('refund'), 'refund'));
  if (n('pending')) parts.push(`${n('pending')} pending`);
  return parts.join(' · ');
}

const pairedIds = (s: State): Set<string> =>
  new Set(toRows(s.tx, s.rules).filter((r) => r.paired && r.status === 'charged').map((r) => r.id));

export function renderTransactions(s: State, md: MonthData): HTMLElement {
  queueMicrotask(watchHeader);
  const monthTx = s.tx.filter((t) => t.month === md.month);
  const rows = filterTransactions(s.tx, { month: md.month, category: s.category, card: s.card, day: s.day, merchant: s.merchant,
    maxAmount: s.maxAmount, weekday: s.weekday, query: s.query, sort: s.sort });
  const cards = new Set(monthTx.map((t) => t.card));
  const ctx: RowCtx = { s, est: pendingIls(s.tx, md), showCard: cards.size > 1 && !s.card, showDate: s.sort !== 'date' };

  const tools = h('div', { class: 'tools' },
    h('input', { type: 'search', id: 'q', class: 'search', placeholder: 'Search a business', 'aria-label': 'Search a business', value: s.query,
      oninput: (e: Event) => setState({ query: (e.target as HTMLInputElement).value }) }),
    picker('f-category', 'Category', 'All categories', pickerValues(monthTx.map((t) => t.category), s.category), s.category, (v) => setState({ category: v })),
    cards.size > 1 || s.card
      ? picker('f-card', 'Card', 'All cards', pickerValues([...cards], s.card), s.card, (v) => setState({ card: v }), (c) => `•••• ${c}`)
      : null,
    sortControl(s));

  let list: HTMLElement;
  if (!rows.length) {
    list = h('div', { class: 'tx-empty' }, h('p', { class: 'muted' }, 'Nothing matches these filters.'),
      h('button', { type: 'button', class: 'btn', onclick: () => setState(CLEARED) }, 'Clear all filters'));
  } else if (s.sort === 'date') {
    list = h('ul', { class: 'txdays' }, ...groupByDay(rows).map((g) => h('li', { class: 'txday' },
      h('h3', { class: 'txday-h' }, h('span', {}, weekdayLabel(at(g.date))), g.rows.every((t) => t.status === 'pending')
        ? h('span', { class: 'txday-p' }, 'on the way')
        : h('span', { class: 'num' }, ils(g.total))),
      h('ul', { class: 'txlist' }, ...g.rows.map((t) => row(t, ctx))))));
  } else {
    list = h('ul', { class: 'txlist' }, ...rows.map((t) => row(t, ctx)));
  }

  return h('section', { class: 'card txcard', id: 'transactions' },
    h('h2', {}, 'Transactions'), tools, chips(s),
    h('p', { class: 'txcount muted num', 'aria-live': 'polite' }, rows.length ? countLine(rows, pairedIds(s)) : ''),
    list);
}
