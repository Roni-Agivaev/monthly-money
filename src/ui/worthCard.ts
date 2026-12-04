import type { MonthData } from '../insights/prep';
import { worthCandidates, worthTally } from '../insights/worth';
import { dayLabel, ils } from '../lib/format';
import type { Transaction } from '../types';
import { errorText, rate } from './actions';
import { bdiList, h } from './dom';
import { setState, type State } from './store';

let lastError = '';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rates, sliding `row` out first when given; resolves to an error message, or '' once saved. */
async function choose(id: string, worth: boolean | null, row: HTMLElement | null): Promise<string> {
  if (row) {
    lastError = '';
    row.classList.add('leaving');
    if (!reduced()) await new Promise((r) => setTimeout(r, 160));
  }
  try {
    await rate(id, worth);
    return '';
  } catch (e) {
    const msg = `Couldn't save that rating. ${errorText(e)}`;
    if (row) {
      lastError = msg;
      // The rollback already redrew the page before the message existed; draw it once more with the message.
      setState({});
    }
    return msg;
  }
}

function worthButtons(id: string, prefix: string, row: () => HTMLElement): HTMLElement {
  const btn = (worth: boolean, text: string) => h('button', {
    type: 'button', id: `${prefix}-${worth ? 'yes' : 'no'}`, class: `btn worth-btn${worth ? ' yes' : ' no'}`,
    onclick: () => void choose(id, worth, row()),
  }, text);
  return h('span', { class: 'worth-btns' }, btn(true, 'Worth it'), btn(false, 'Not really'));
}

/** The rating control in a purchase's details: pressed state, change or clear; redraws itself. */
export function worthDetails(id: string, ratings: () => Map<string, boolean>): HTMLElement {
  const box = h('div', { class: 'worth-detail' });
  const draw = (error = '') => {
    const current = ratings().get(id);
    const pick = async (v: boolean | null) => draw(await choose(id, v, null));
    const btn = (worth: boolean, text: string) => h('button', {
      type: 'button', class: `btn worth-btn${worth ? ' yes' : ' no'}`, 'aria-pressed': String(current === worth),
      onclick: () => void pick(current === worth ? null : worth),
    }, text);
    box.replaceChildren(
      h('h3', {}, 'Worth it?'),
      h('span', { class: 'worth-btns' }, btn(true, 'Worth it'), btn(false, 'Not really'),
        current !== undefined ? h('button', { type: 'button', class: 'linkish', onclick: () => void pick(null) }, 'Clear') : null),
      ...(error ? [h('p', { class: 'error', role: 'alert' }, error)] : []));
  };
  draw();
  return box;
}

function tallyLine(md: MonthData, st: State, done: boolean): HTMLElement | null {
  const t = worthTally(md, st.ratings);
  if (!t.rated) return null;
  const names = t.topNotWorth.map((n) => n.merchant);
  if (!t.notWorthTotal) {
    return h('p', { class: 'worth-tally num' }, done ? 'All rated, and all of it was worth it. Nice.' : `So far everything you rated (${ils(t.ratedTotal)}) was worth it.`);
  }
  return h('p', { class: 'worth-tally num' },
    done ? 'All rated. ' : `You've rated ${ils(t.ratedTotal)} this month: `,
    h('b', { class: 'up' }, ils(t.notWorthTotal)), ' wasn’t worth it',
    names.length ? h('span', {}, ' (', ...bdiList(names, ', '), ')') : null, '.');
}

/** "Worth it?": rate this month's biggest optional purchases, three at a time. */
export function worthCard(st: State, md: MonthData): HTMLElement | null {
  const list = worthCandidates(md, st.ratings);
  const tally = tallyLine(md, st, list.length === 0);
  if (!list.length && !tally) return null;
  const rows = list.map((t: Transaction, i) => {
    const li: HTMLLIElement = h('li', { class: 'worth-row' },
      h('span', { class: 'worth-what' }, h('bdi', { class: 'worth-name' }, t.merchant),
        h('span', { class: 'muted small num' }, `${dayLabel(t.date)} · ${ils(t.amount_ils ?? 0)}`)),
      worthButtons(t.id, `worth-${i}`, () => li));
    return li;
  });
  return h('section', { class: 'card worth', id: 'worth' },
    h('h2', {}, 'Worth it?'),
    list.length ? h('p', { class: 'muted' }, 'Your biggest fun-money buys this month. Was each one worth it?') : null,
    list.length ? h('ul', { class: 'worth-list' }, ...rows) : null,
    lastError ? h('p', { class: 'error', role: 'alert' }, lastError) : null,
    tally);
}
