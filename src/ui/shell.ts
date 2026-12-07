import { prepMonth, type MonthData } from '../insights/prep';
import { monthLabel } from '../lib/format';
import { focusWhenDrawn, h } from './dom';
import { chevronLeft, chevronRight, gear, plus } from './icons';
import { getState, setState, subscribe, type State, type Tab } from './store';

type View = (s: State, md: MonthData) => HTMLElement;

const placeholder = (name: string): View => () => h('section', { class: 'card' }, h('h2', {}, name), h('p', { class: 'muted' }, 'Coming soon.'));

/** main.ts replaces these entries with the real views. */
export const VIEWS: Record<Tab, View> = {
  overview: placeholder('Overview'),
  insights: placeholder('Insights'),
  transactions: placeholder('Transactions'),
  plan: placeholder('Plan'),
};

/** Set by main.ts: the import flow and the settings sheet. */
export const hooks = {
  startImport: (_file: File): void => {},
  openSettings: (): void => {},
};

const TEXT_TYPES = new Set(['search', 'text', 'email']);
const TABS: [Tab, string][] = [['overview', 'Overview'], ['insights', 'Insights'], ['transactions', 'Transactions'], ['plan', 'Plan']];

function monthPicker(md: MonthData): HTMLElement | null {
  if (!md.months.length || !md.month) return null;
  const i = md.months.indexOf(md.month);
  const go = (m: string) => setState({ month: m });
  return h('div', { class: 'month-pick' },
    h('button', { type: 'button', id: 'month-prev', class: 'icon-btn', 'aria-label': 'Previous month', disabled: i <= 0, onclick: () => go(md.months[i - 1]) }, chevronLeft()),
    h('select', { id: 'month-select', class: 'select', 'aria-label': 'Month', onchange: (e: Event) => go((e.target as HTMLSelectElement).value) },
      ...[...md.months].reverse().map((m) => h('option', { value: m, selected: m === md.month }, monthLabel(m)))),
    h('button', { type: 'button', id: 'month-next', class: 'icon-btn', 'aria-label': 'Next month', disabled: i >= md.months.length - 1, onclick: () => go(md.months[i + 1]) }, chevronRight()));
}

function emptyState(pick: () => void): HTMLElement {
  return h('section', { class: 'card empty' },
    h('h1', { class: 'title' }, 'Money flows. You decide where.'),
    h('p', { class: 'muted' }, 'Add the Excel export from your card company to see where your money went.'),
    h('button', { type: 'button', class: 'btn-main', onclick: pick }, 'Add your first export'));
}

export function mountApp(root: HTMLElement): void {
  const fileInput = h('input', { type: 'file', accept: '.xlsx,.xls', hidden: true });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) hooks.startImport(f);
  });
  const pick = () => fileInput.click();

  const header = h('header', { class: 'top' });
  const main = h('main', { class: 'view' });
  const nav = h('nav', { class: 'tabs', 'aria-label': 'Sections' });
  root.replaceChildren(header, main, nav, fileInput);

  // Listen on the elements created here (not the long-lived root) so remounts and the sign-in screen never see stale handlers.
  for (const area of [header, main, nav]) {
    area.addEventListener('dragover', (e) => e.preventDefault());
    area.addEventListener('drop', (e) => {
      e.preventDefault();
      const f = e.dataTransfer?.files[0];
      if (f) hooks.startImport(f);
    });
  }

  const render = () => {
    const s = getState();
    const md = prepMonth(s.tx, s.rules, s.month);

    // Remember focus (and caret) so keyboard users keep their place across re-renders.
    const active = document.activeElement as HTMLElement | null;
    const focusId = active && root.contains(active) ? active.id : '';
    const caret = active instanceof HTMLInputElement && TEXT_TYPES.has(active.type) ? active.selectionStart : null;

    header.replaceChildren(
      h('span', { class: 'brand' }, 'Monthly Money'),
      monthPicker(md) ?? '',
      h('button', { type: 'button', id: 'add-export', class: 'btn-main small', onclick: pick }, plus(), 'Add export'),
      h('button', { type: 'button', id: 'open-settings', class: 'icon-btn', 'aria-label': 'Settings', onclick: () => hooks.openSettings() }, gear()));

    let view: HTMLElement;
    if (s.loading && !s.tx.length) view = h('p', { class: 'muted center' }, 'Loading your transactions…');
    else if (!s.tx.length) view = emptyState(pick);
    else view = VIEWS[s.tab](s, md);
    if (s.error) view.prepend(h('p', { class: 'error', role: 'alert' }, s.error));
    main.replaceChildren(view);

    nav.replaceChildren(...TABS.map(([tab, label]) =>
      h('button', { type: 'button', id: `tab-${tab}`, 'aria-current': s.tab === tab ? 'page' : null, onclick: () => setState({ tab }) }, label)));

    const el = focusId ? document.getElementById(focusId) : null;
    // Not there yet, e.g. the month bars: their svg is drawn once the chart box has a width.
    focusWhenDrawn(focusId && !el ? focusId : '');
    if (el && !(el as HTMLButtonElement).disabled) {
      el.focus();
      if (el instanceof HTMLInputElement && caret !== null && TEXT_TYPES.has(el.type)) el.setSelectionRange(caret, caret);
    }
  };

  subscribe(render);
  render();
}
