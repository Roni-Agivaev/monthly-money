import { daysInMonth } from '../insights/prep';
import { suggestTarget, targetFor, targetProgress } from '../insights/target';
import { ils, pct } from '../lib/format';
import { errorText, saveTarget } from './actions';
import { h } from './dom';
import { setState, type State } from './store';

const MIN = 100, MAX = 1_000_000;
const SVG = 'http://www.w3.org/2000/svg';

/** Survive re-renders: whether the form is open while a target exists, and the last save error. */
let editing = false;
let lastError = '';
let draft = ''; // what was typed, kept when an error redraws the card

function ring(share: number, over: boolean, label: string): SVGSVGElement {
  const r = 34, c = 2 * Math.PI * r;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 84 84');
  svg.setAttribute('class', `t-ring${over ? ' over' : ''}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  const circle = (cls: string, dash?: string) => {
    const el = document.createElementNS(SVG, 'circle');
    el.setAttribute('cx', '42'); el.setAttribute('cy', '42'); el.setAttribute('r', String(r)); el.setAttribute('class', cls);
    if (dash) el.setAttribute('stroke-dasharray', dash);
    svg.append(el);
  };
  circle('t-track');
  circle('t-fill', `${(Math.min(share, 1) * c).toFixed(2)} ${c.toFixed(2)}`);
  return svg;
}

function form(month: string, suggestion: number | null, current: number | null): HTMLElement {
  const input = h('input', {
    id: 'target-input', class: 'field num', type: 'text', inputmode: 'numeric', autocomplete: 'off',
    'aria-label': 'Monthly target in shekels', placeholder: suggestion ? String(suggestion) : '7000',
    value: draft || (current ? String(current) : ''),
    oninput: (e: Event) => { draft = (e.target as HTMLInputElement).value; },
  });
  const save = async (amount: number, btn: HTMLButtonElement) => {
    if (!Number.isInteger(amount) || amount < MIN || amount > MAX) {
      lastError = `Use a whole number between ${ils(MIN)} and ${ils(MAX)}.`;
      setState({});
      return;
    }
    btn.disabled = true;
    try {
      await saveTarget(month, amount);
      lastError = '';
      editing = false;
      draft = '';
      setState({});
    } catch (e) {
      lastError = `Couldn't save that. ${errorText(e)}`;
      btn.disabled = false;
      setState({});
    }
  };
  const typed = () => Number(input.value.replace(/[₪,\s]/g, ''));
  const setBtn: HTMLButtonElement = h('button', { type: 'submit', id: 'target-set', class: 'btn' }, 'Set');
  return h('form', {
    class: 't-form',
    onsubmit: (e: Event) => { e.preventDefault(); void save(typed(), setBtn); },
  },
    suggestion && !current
      ? h('button', { type: 'button', id: 'target-suggest', class: 'btn-main', onclick: (e: Event) => void save(suggestion, e.currentTarget as HTMLButtonElement) },
        `Set ${ils(suggestion)}`)
      : null,
    h('span', { class: 't-own' }, suggestion && !current ? h('span', { class: 'muted' }, 'or your own') : null, input, setBtn),
    current ? h('button', { type: 'button', class: 'linkish', onclick: () => { editing = false; lastError = ''; draft = ''; setState({}); } }, 'Cancel') : null);
}

/** The monthly target: a ring against it, or a one-tap way to set one. */
export function targetCard(st: State, month: string, total: number, fresh: { partial: boolean; lastDay: number }): HTMLElement {
  const target = targetFor(st.targets, month);
  const err = lastError ? h('p', { class: 'error', role: 'alert' }, lastError) : null;

  if (target === null || editing) {
    const suggestion = suggestTarget(st.tx, st.rules, month);
    return h('section', { class: 'card target', id: 'target' },
      h('h2', {}, target === null ? 'Set a monthly target' : 'Change your target'),
      h('p', { class: 'muted t-why' }, target === null
        ? `Pick a number to aim for.${suggestion ? ' The suggestion comes from your own months.' : ''} The app checks it for you every month.`
        : `The new number counts from ${month === st.month || st.month === null ? 'this month' : 'the month you are looking at'} on; earlier months keep theirs.`),
      form(month, suggestion, target), err);
  }

  const p = targetProgress(total, target, fresh.partial, fresh.lastDay, daysInMonth(month));
  const over = p.over > 0;
  const label = `${ils(total)} of your ${ils(target)} target${over ? `, ${ils(p.over)} over` : ''}`;
  return h('section', { class: 'card target', id: 'target' },
    h('div', { class: 't-row' },
      h('div', { class: 't-ring-box' }, ring(p.share, over, label),
        h('span', { class: `t-pct num${over ? ' up' : ''}`, 'aria-hidden': 'true' }, pct(p.share))),
      h('div', { class: 't-text' },
        h('h2', {}, 'Monthly target'),
        h('p', { class: 't-main num' }, h('b', {}, ils(total)), ` of ${ils(target)}`),
        over
          ? h('p', { class: 't-sub num up' }, `${ils(p.over)} over${fresh.partial ? ' already' : ''}`)
          : h('p', { class: 't-sub num' }, `${ils(-p.over)} left${fresh.partial ? '' : ' unspent'}`),
        p.projected !== null
          ? h('p', { class: `t-sub num ${!over && p.projected > target ? 'up' : 'muted'}` },
            `At this pace you'll end near ${ils(p.projected)}${!over && p.projected > target ? `, ${ils(p.projected - target)} over` : ''}.`)
          : null,
        h('button', { type: 'button', id: 'target-change', class: 'linkish', onclick: () => { editing = true; setState({}); } }, 'Change'))),
    err);
}
