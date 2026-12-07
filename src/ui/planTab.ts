import './plan.css';
import { forecast, MAX_POTS, planTotal, suggestCap, type Forecast, type PlanExtra, type SavedPlan } from '../insights/plan';
import type { MonthData } from '../insights/prep';
import { ils, monthLabel } from '../lib/format';
import { errorText, savePlan, toggleSubscription } from './actions';
import { h } from './dom';
import { close } from './icons';
import { setState, type State } from './store';

const MAX = 1_000_000;
const NAME_MAX = 40;

interface Draft {
  month: string;
  pots: Map<string, number>;
  extras: PlanExtra[];
  buffer: number;
  invalid: Set<string>; // ids of amount fields that don't hold a valid amount
  note: string; // inline note under the pots, e.g. the 4-pot limit
  error: string; // save error
  extraError: string;
  newName: string; // the add-extra fields, kept across redraws
  newAmount: string;
  newCategory: string;
  bufferTouched: boolean; // until you type one, an unsaved buffer follows the suggestion
  unfixed: string | null; // the merchant just taken out of fixed costs, for the undo line
  fixedError: string;
}

/** Survives re-renders; reset when the planned month changes. */
let draft: Draft | null = null;

const KIND: Record<string, string> = { Bill: 'Bill', Subscription: 'Subscription', Installment: 'Installment' };
const nameOf = (month: string) => monthLabel(month).split(' ')[0];

function fromSaved(month: string, saved: SavedPlan | undefined, f: Forecast): Draft {
  return {
    month,
    pots: new Map(saved?.pots.map((p) => [p.category, p.cap]) ?? []),
    extras: saved ? saved.extras.map((e) => ({ ...e })) : [],
    buffer: saved ? saved.buffer : f.buffer,
    invalid: new Set(), note: '', error: '', extraError: '', newName: '', newAmount: '', newCategory: '', bufferTouched: !!saved, unfixed: null, fixedError: '',
  };
}

const input = (d: Draft) => ({ pots: [...d.pots].map(([category, cap]) => ({ category, cap })), extras: d.extras, buffer: d.buffer });

/** Whole shekels 0..1,000,000, commas and ₪ allowed; null when not valid. */
function amountOf(text: string): number | null {
  const t = text.replace(/[₪,\s]/g, '');
  if (!/^\d+$/.test(t)) return null;
  const v = Number(t);
  return v <= MAX ? v : null;
}

function sameAsSaved(d: Draft, saved: SavedPlan | undefined): boolean {
  if (!saved) return false;
  const key = (pots: [string, number][], extras: PlanExtra[], buffer: number) =>
    JSON.stringify([[...pots].sort(([a], [b]) => a.localeCompare(b)), extras, buffer]);
  return key([...d.pots], d.extras, d.buffer) === key(saved.pots.map((p) => [p.category, p.cap]), saved.extras, saved.buffer);
}

/** An amount field that updates the draft and the total in place (no re-render, so focus and caret stay). */
function amountField(id: string, label: string, value: number, onValue: (v: number) => void, refresh: () => void): HTMLInputElement {
  return h('input', {
    id, class: 'field num plan-amt', type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': label,
    value: String(value),
    oninput: (e: Event) => {
      if (!draft) return;
      const el = e.target as HTMLInputElement;
      const v = amountOf(el.value);
      if (v === null) draft.invalid.add(id);
      else { draft.invalid.delete(id); onValue(v); }
      el.setAttribute('aria-invalid', String(v === null));
      refresh();
    },
  });
}

export function renderPlan(st: State, _md: MonthData): HTMLElement {
  const f = forecast(st.tx, st.rules, st.plans);
  if (!f) return h('section', { class: 'card' }, h('h2', {}, 'Plan next month'), h('p', { class: 'muted' }, 'Add an export first.'));
  const saved = st.plans.find((p) => p.month === f.month);
  if (!draft || draft.month !== f.month) draft = fromSaved(f.month, saved, f);
  const d = draft;
  if (!d.bufferTouched) d.buffer = f.buffer;
  const month = nameOf(f.month);

  // Total bar: updated in place while typing.
  const totalEl = h('b', { id: 'plan-total', class: 'num' });
  const statusEl = h('p', { id: 'plan-status', class: 'plan-status muted', 'aria-live': 'polite' });
  const saveBtn: HTMLButtonElement = h('button', { type: 'button', id: 'plan-save', class: 'btn-main' }, 'Save plan');
  const refresh = () => {
    const bad = d.invalid.size > 0;
    const { total } = planTotal(f, input(d));
    totalEl.textContent = bad ? '—' : ils(total);
    const same = sameAsSaved(d, saved);
    statusEl.textContent = bad ? 'Fix the highlighted amounts to save.'
      : same ? `Saved — it's your ${month} target now.`
        : saved ? 'Unsaved changes' : '';
    saveBtn.disabled = bad || same || total <= 0;
  };

  saveBtn.addEventListener('click', async () => {
    const { total } = planTotal(f, input(d));
    saveBtn.disabled = true;
    d.error = '';
    try {
      await savePlan({ month: f.month, ...input(d), total, forecast: f.total });
    } catch (e) {
      d.error = `Couldn't save the plan. ${errorText(e)}`;
      setState({});
    }
  });

  // Fixed costs. "Not monthly" marks the merchant as not a subscription, everywhere in the app.
  const setMonthly = async (merchant: string, value: false | null) => {
    d.fixedError = '';
    try {
      await toggleSubscription(merchant, value);
      d.unfixed = value === false ? merchant : null;
    } catch (e) {
      d.fixedError = `Couldn't change ${merchant}. ${errorText(e)}`;
    }
    setState({});
  };
  const fixed = h('section', { class: 'card', id: 'plan-fixed' },
    h('div', { class: 'plan-head' }, h('h2', {}, 'Fixed costs'), h('b', { class: 'num' }, ils(f.fixedTotal))),
    h('p', { class: 'muted' }, 'Bills and subscriptions charged at about the same amount each month, and installments still running.'),
    f.fixed.length
      ? h('ul', { class: 'plan-list' }, ...f.fixed.map((l, i) => h('li', {},
        h('span', { class: 'plan-what' }, h('bdi', { class: 'plan-name' }, l.label), h('span', { class: 'muted small' }, l.note ? `${KIND[l.kind]} · ${l.note}` : KIND[l.kind])),
        h('span', { class: 'plan-ctl' },
          l.kind === 'Installment' ? null : h('button', {
            type: 'button', id: `unfix-${i}`, class: 'btn pot-toggle', 'aria-label': `${l.label} is not monthly`,
            onclick: () => setMonthly(l.label, false),
          }, 'Not monthly'),
          h('span', { class: 'num' }, ils(l.amount))))))
      : h('p', { class: 'muted' }, 'No bills, subscriptions or installments found.'),
    d.unfixed ? h('p', { class: 'plan-note', role: 'status' }, h('bdi', {}, d.unfixed), ' now counts as ordinary spending. ',
      h('button', { type: 'button', id: 'unfix-undo', class: 'btn pot-toggle', onclick: () => setMonthly(d.unfixed!, null) }, 'Undo')) : null,
    d.fixedError ? h('p', { class: 'error', role: 'alert' }, d.fixedError) : null);

  // Everyday
  const planned = planTotal(f, input(d)).everyday;
  const potCount = d.pots.size;
  const everyday = h('section', { class: 'card', id: 'plan-everyday' },
    h('div', { class: 'plan-head' }, h('h2', {}, 'Every month'), h('b', { class: 'num' }, ils(planned.reduce((s, l) => s + l.planned, 0)))),
    h('p', { class: 'muted' }, `What you spend on every month, by category, with recent months counting more. Make up to ${MAX_POTS} of the optional ones a pot with a cap.`),
    h('ul', { class: 'plan-list' }, ...planned.map((l, i) => {
      const canPot = l.group === 'Optional';
      const toggle = canPot ? h('button', {
        type: 'button', id: `pot-${i}`, class: 'btn pot-toggle', 'aria-pressed': String(l.pot),
        onclick: () => {
          d.note = '';
          if (l.pot) { d.pots.delete(l.category); d.invalid.delete(`cap-${i}`); }
          else if (potCount >= MAX_POTS) d.note = `Up to ${MAX_POTS} pots — they work best when there are few.`;
          else d.pots.set(l.category, suggestCap(l.usual));
          setState({});
        },
      }, l.pot ? 'Pot' : 'Make it a pot') : null;
      return h('li', { class: l.pot ? 'is-pot' : '' },
        h('span', { class: 'plan-what' }, h('bdi', { class: 'plan-name' }, l.category),
          h('span', { class: 'muted small plan-sub' }, l.usual ? `usual ${ils(l.usual)}` : 'not in your usual month',
            l.top.length ? h('bdi', {}, ` · mostly ${l.top.join(', ')}`) : null)),
        h('span', { class: 'plan-ctl' },
          toggle,
          l.pot
            ? amountField(`cap-${i}`, `Cap for ${l.category}`, l.planned, (v) => d.pots.set(l.category, v), refresh)
            : h('span', { class: 'num' }, ils(l.usual))));
    })),
    d.note ? h('p', { class: 'plan-note', role: 'status' }, d.note) : null);

  // Extras
  const nameIn = h('input', {
    id: 'extra-name', class: 'field', type: 'text', maxlength: NAME_MAX, placeholder: 'e.g. Gift', 'aria-label': 'What is it?',
    value: d.newName, oninput: (e: Event) => { d.newName = (e.target as HTMLInputElement).value; },
  });
  const categories = [...new Set(st.tx.map((t) => t.category))].sort((a, b) => a.localeCompare(b));
  const tagIn = h('select', {
    id: 'extra-tag', class: 'select', 'aria-label': 'Category',
    onchange: (e: Event) => { d.newCategory = (e.target as HTMLSelectElement).value; },
  }, h('option', { value: '', disabled: true, ...(d.newCategory ? {} : { selected: true }) }, 'Category'),
    ...categories.map((c) => h('option', { value: c, ...(c === d.newCategory ? { selected: true } : {}) }, c)));
  const amtIn = h('input', {
    id: 'extra-amount', class: 'field num plan-amt', type: 'text', inputmode: 'numeric', placeholder: '₪', 'aria-label': 'How much?',
    value: d.newAmount, oninput: (e: Event) => { d.newAmount = (e.target as HTMLInputElement).value; },
  });
  const extras = h('section', { class: 'card', id: 'plan-extras' },
    h('div', { class: 'plan-head' }, h('h2', {}, 'Your extras'),
      d.extras.length ? h('b', { class: 'num' }, ils(d.extras.reduce((s, e) => s + e.amount, 0))) : null),
    h('p', { class: 'muted' }, `Anything you already know is coming in ${month}: a gift, a car service, a trip.`),
    d.extras.length ? h('ul', { class: 'plan-list' }, ...d.extras.map((e, i) => h('li', {},
      h('span', { class: 'plan-what' }, h('bdi', { class: 'plan-name' }, e.name), e.category ? h('span', { class: 'muted small' }, e.category) : null),
      h('span', { class: 'plan-ctl' }, h('span', { class: 'num' }, ils(e.amount)),
        h('button', {
          type: 'button', id: `extra-rm-${i}`, class: 'icon-btn', 'aria-label': `Remove ${e.name}`,
          onclick: () => { d.extras.splice(i, 1); setState({}); },
        }, close()))))) : null,
    h('form', {
      class: 'extra-add',
      onsubmit: (ev: Event) => {
        ev.preventDefault();
        const name = nameIn.value.trim();
        const amount = amountOf(amtIn.value);
        if (!name) d.extraError = 'Give it a short name.';
        else if (!d.newCategory) d.extraError = 'Pick a category, so the review can check it.';
        else if (amount === null || amount === 0) d.extraError = 'Add an amount in whole shekels.';
        else { d.extras.push({ name: name.slice(0, NAME_MAX), amount, category: d.newCategory }); d.extraError = ''; d.newName = ''; d.newAmount = ''; d.newCategory = ''; }
        setState({});
        if (!d.extraError) document.getElementById('extra-name')?.focus();
      },
    }, nameIn, tagIn, amtIn, h('button', { type: 'submit', id: 'extra-add', class: 'btn' }, 'Add')),
    d.extraError ? h('p', { class: 'error', role: 'alert' }, d.extraError) : null);

  // Now and then: irregular categories, big one-offs, and what past plans taught.
  const parts = [
    ...f.occasional.map((o) => h('li', {},
      h('span', { class: 'plan-what' }, h('bdi', { class: 'plan-name' }, o.category),
        h('span', { class: 'muted small plan-sub' }, `${o.months} of ${f.basedOn.length} months`, o.top.length ? h('bdi', {}, ` · mostly ${o.top.join(', ')}`) : null)),
      h('span', { class: 'num' }, `${ils(o.monthly)}/mo`))),
    f.oneOffMonthly ? h('li', {},
      h('span', { class: 'plan-what' }, h('span', { class: 'plan-name' }, 'Big one-offs'),
        h('span', { class: 'muted small' }, `single buys of ${ils(f.oneOffThreshold)} or more`)),
      h('span', { class: 'num' }, `${ils(f.oneOffMonthly)}/mo`)) : null,
    f.learned.raise ? h('li', {},
      h('span', { class: 'plan-what' }, h('span', { class: 'plan-name' }, 'Learned from your plans'),
        h('span', { class: 'muted small' }, `you spent about this much more than forecast`)),
      h('span', { class: 'num' }, `+${ils(f.learned.raise)}`)) : null,
  ].filter((x): x is HTMLLIElement => x !== null);
  const nowAndThen = h('section', { class: 'card', id: 'plan-buffer' },
    h('div', { class: 'plan-head' }, h('h2', {}, 'Now and then'),
      amountField('plan-buffer-input', 'Now and then', d.buffer, (v) => { d.buffer = v; d.bufferTouched = true; }, refresh)),
    h('p', { class: 'muted' }, parts.length
      ? `Spending that comes some months and not others. Most plans forget it. Suggested: ${ils(f.buffer)}.`
      : 'Nothing irregular in your recent months. A small buffer still helps.'),
    parts.length ? h('ul', { class: 'plan-list' }, ...parts) : null);

  const bar = h('div', { class: 'plan-bar' },
    h('div', { class: 'plan-sum' },
      h('p', { class: 'muted small num' }, `${month} plan · usual month ${ils(f.usualMonth)}`),
      h('p', { class: 'plan-total' }, totalEl)),
    saveBtn,
    statusEl,
    d.error ? h('p', { class: 'error', role: 'alert' }, d.error) : null);

  const based = f.basedOn.length === 1
    ? `Built from ${monthLabel(f.basedOn[0])} only — it gets sharper as you add months.`
    : `Built from your last ${f.basedOn.length} months. Adjust anything, then save.`;
  const { checked, accuracy } = f.learned;
  const learnedLine = accuracy !== null
    ? `Your last ${checked.length} forecasts were off by ${accuracy}% on average. Each finished month sharpens the next.`
    : checked.length ? `Checked against your ${nameOf(checked[0].month)} plan. Each finished month sharpens the next.`
      : 'Each month you plan and finish teaches the next forecast.';
  const view = h('div', { class: 'plan' },
    h('header', { class: 'plan-intro' }, h('h1', {}, `Plan ${monthLabel(f.month)}`), h('p', { class: 'muted' }, based), h('p', { class: 'muted small' }, learnedLine)),
    fixed, everyday, extras, nowAndThen, bar);
  refresh();
  return view;
}
