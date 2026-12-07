import './home.css';
import * as d3 from 'd3';
import { split } from '../insights/breakdowns';
import { records } from '../insights/calendar';
import { cut, type CutItem, type DetailPart } from '../insights/cut';
import type { MonthData } from '../insights/prep';
import { pendingEstimate } from '../insights/recurring';
import { addMonths, freshness, pace, typical, type Pace, type Typical } from '../insights/stats';
import { summary, type Summary } from '../insights/summary';
import { dayLabel, ils, money, monthLabel, pct } from '../lib/format';
import { GROUP_COLOR, paceChart, ringChart } from './charts';
import { bdiList, chartSlot, h } from './dom';
import { arrowDown, arrowUp, info, trophy } from './icons';
import { habitsCard, smallCard, weekdaysCard } from './habitCards';
import { freshStartCard, planReviewCard } from './planCards';
import { setState, type State } from './store';
import { targetCard } from './targetCard';
import { worthCard } from './worthCard';

const EATING_OUT = 'Restaurants & cafés';
const monthName = d3.utcFormat('%B');
const nameOf = (month: string) => monthName(new Date(month + '-01T00:00:00Z'));

const detailNodes = (parts: DetailPart[]) =>
  parts.map((p) => ('name' in p ? h('bdi', {}, p.name) : 'amount' in p ? ils(p.amount) : p.text));

const stat = (value: string, label: string) => h('span', {}, h('b', { class: 'num' }, value), ' ', label);

/** A signed comparison line: arrow icon + text, coloured bad when over and ok when under. */
function compare(delta: number, text: string, quiet = false): HTMLElement {
  const over = delta > 0;
  return h('p', { class: `compare${quiet ? ' quiet' : over ? ' up' : ' down'}` }, over ? arrowUp() : arrowDown(), h('span', { class: 'num' }, text));
}

/** This month against last month: at the same day while the month fills in, otherwise in full. */
function vsLastMonth(s: Summary, p: Pace, partial: boolean): { delta: number; month: string; byDay: number | null } | null {
  if (partial && p.atDay.lastMonth !== null) {
    return { delta: p.atDay.thisMonth - p.atDay.lastMonth, month: addMonths(s.month, -1), byDay: p.atDay.day };
  }
  return s.delta !== null && s.prevMonth ? { delta: s.delta, month: s.prevMonth, byDay: null } : null;
}

function rangeStrip(t: Typical, total: number, partial: boolean): HTMLElement {
  // A month still filling in can't be the lowest yet, but it can already be the highest.
  const lo = partial ? t.min : Math.min(t.min, total), hi = Math.max(t.max, total);
  const at = (v: number) => `${hi > lo ? Math.max(0, ((v - lo) / (hi - lo)) * 100) : 50}%`;
  const label = `This month ${ils(total)}${partial ? ' so far' : ''}. Your months run from ${ils(lo)} to ${ils(hi)}, usually ${ils(t.median)}.`;
  return h('div', { class: 'range' },
    h('div', { class: 'range-track', role: 'img', 'aria-label': label },
      h('span', { class: 'range-tick', style: `left:${at(t.median)}` }),
      h('span', { class: `range-dot${partial ? ' partial' : ''}`, style: `left:${at(total)}`, title: `This month ${ils(total)}` })),
    h('p', { class: 'range-labels muted num', 'aria-hidden': 'true' },
      h('span', {}, 'lowest ', h('b', {}, ils(lo))),
      h('span', {}, 'usual ', h('b', {}, ils(t.median))),
      h('span', {}, 'highest ', h('b', {}, ils(hi)))));
}

function drill(c: CutItem): void {
  const reset = { category: null, card: null, day: null, merchant: null, maxAmount: null, weekday: null, query: '' };
  if (c.kind === 'Subscriptions') {
    setState({ ...reset, tab: 'insights' });
    document.getElementById('recurring')?.scrollIntoView({ block: 'start' });
  } else if (c.key === 'eating-out') {
    setState({ ...reset, tab: 'transactions', category: EATING_OUT });
  } else {
    setState({ ...reset, tab: 'transactions', merchant: c.label });
  }
}

const KIND_LABEL: Record<CutItem['kind'], string | null> = { 'Big one-off': 'One-off', Habit: 'Habit', Subscriptions: null };

export function renderOverview(st: State, md: MonthData): HTMLElement {
  const s = summary(md);
  if (!s) return h('p', { class: 'muted' }, 'No transactions yet.');
  const month = s.month;
  const fresh = freshness(md);
  const ty = typical(st.tx, st.rules, month);
  const pc = pace(st.tx, st.rules, month);
  const parts = split(md);
  const fun = parts.find((p) => p.group === 'Optional')!;
  const last = vsLastMonth(s, pc, fresh.partial);
  const lastText = (l: NonNullable<typeof last>) =>
    `${ils(Math.abs(l.delta))} ${l.delta > 0 ? 'more' : 'less'} than ${nameOf(l.month)}${l.byDay ? ` by day ${l.byDay}` : ''}`;

  // Hero: sits on the page background, not in a card.
  let primary: HTMLElement | null = null;
  if (ty) {
    const v = ty.vsMedian;
    const usual = fresh.partial ? 'your usual pace' : 'a usual month';
    primary = Math.abs(v) < 1
      ? h('p', { class: 'compare' }, `Right on ${usual}`)
      : compare(v, `${ils(Math.abs(v))} ${v < 0 ? 'under' : 'over'} ${usual}`);
  } else if (last) {
    primary = compare(last.delta, lastText(last));
  }
  const secondary = ty && last ? compare(last.delta, lastText(last), true) : null;

  const range = fresh.to === null ? 'No charges posted yet'
    : fresh.partial ? `1–${dayLabel(fresh.to)} · still filling in` : 'Full month';

  const hero = h('section', { class: 'hero', id: 'hero' },
    h('div', { class: 'hero-main' },
      h('h1', {}, monthLabel(month)),
      h('p', { class: 'hero-range muted' }, range),
      h('p', { class: 'big num' }, ils(s.total)),
      primary, secondary),
    h('div', { class: 'hero-side' },
      ty ? rangeStrip(ty, s.total, fresh.partial) : null,
      h('p', { class: 'meta muted' },
        stat(String(s.purchases), s.purchases === 1 ? 'purchase' : 'purchases'),
        stat(ils(s.avgPerDay), 'a day'),
        s.refunds ? stat(ils(s.refunds), 'refunded') : null)),
    h('p', { class: 'lede' },
      s.topCategory
        ? h('span', {}, h('bdi', {}, s.topCategory), ' led the month',
          s.topCategoryWho.length ? h('span', {}, ', mostly ', ...bdiList(s.topCategoryWho)) : null, '. ')
        : null,
      fun.total > 0 ? h('span', { class: 'num' }, `${ils(fun.total)} (${pct(fun.share)}) went on the fun stuff.`) : 'Nothing went on the fun stuff yet.'));

  const newRecords = records(st.tx, st.rules, month).filter((r) => r.isNew);
  const recordRow = newRecords.length
    ? h('ul', { class: 'records', id: 'records', 'aria-label': 'New records this month' }, ...newRecords.map((r) =>
      h('li', { class: 'badge badge-record', title: r.value }, trophy(), `New record · ${r.label}`)))
    : null;

  // Pace
  const prevName = nameOf(addMonths(month, -1));
  const atDay = pc.atDay;
  let note: string | null = null;
  if (fresh.partial && atDay.typical !== null && atDay.day) {
    const d = atDay.thisMonth - atDay.typical;
    note = Math.abs(d) < 1 ? `Right on your usual pace for day ${atDay.day}.`
      : `${ils(Math.abs(d))} ${d < 0 ? 'less' : 'more'} than usual by day ${atDay.day}.`;
  } else if (!fresh.partial && ty) {
    // No "₪0 under" note: a month within a shekel of usual says nothing here.
    note = Math.abs(ty.vsMedian) < 1 ? null
      : `You finished ${ils(Math.abs(ty.vsMedian))} ${ty.vsMedian < 0 ? 'under' : 'over'} a usual month.`;
  } else if (atDay.lastMonth !== null && atDay.day) {
    const d = atDay.thisMonth - atDay.lastMonth;
    note = `By day ${atDay.day} you'd spent ${ils(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than in ${prevName}.`;
  }
  const paceCard = h('section', { class: 'card', id: 'pace' },
    h('h2', {}, fresh.partial ? 'Your month so far' : 'How your month added up'),
    h('ul', { class: 'legend-inline', 'aria-hidden': 'true' },
      h('li', {}, h('i', { class: 'swatch' }), 'This month'),
      pc.typical ? h('li', {}, h('i', { class: 'swatch usual' }), 'Usual') : null,
      pc.lastMonth ? h('li', {}, h('i', { class: 'swatch last' }), prevName) : null),
    chartSlot('chart', (w) => paceChart(pc, month, w)),
    note ? h('p', { class: 'pace-note num' }, note) : null);

  // Split
  const splitCard = h('section', { class: 'card', id: 'split' }, h('h2', {}, 'Month split'),
    h('div', { class: 'split' },
      chartSlot('ring', (w) => ringChart(parts, w, { value: pct(fun.share), label: 'fun stuff' })),
      h('ul', { class: 'legend' }, ...parts.map((p) => h('li', {},
        h('i', { class: 'dot', style: `background:${GROUP_COLOR[p.group]}` }), p.group,
        h('b', { class: 'num' }, ils(p.total)), h('em', { class: 'num muted' }, pct(p.share)))))),
    h('details', { class: 'how' },
      h('summary', {}, info(), 'How is this split?'),
      h('p', {}, 'Recurring = standing orders and known subscriptions (you can change any business in its details). Essentials = groceries, fuel, transport, health, insurance, personal care. Everything else is optional.')));

  // Pending
  const pe = pendingEstimate(st.tx, md);
  let pending: HTMLElement | null = null;
  if (pe.items.length) {
    const n = pe.items.length;
    const shown = pe.items.slice(0, 3).flatMap((it, i) => [i ? ', ' : '', h('bdi', {}, it.merchant), ' ', h('span', { class: 'num' }, money(it.amount, it.currency))]);
    const all = pe.totalIls !== null && pe.items.every((it) => it.ils !== null);
    pending = h('p', { class: 'surface pending', id: 'pending' },
      h('b', {}, 'Still on the way: '),
      all ? h('span', { class: 'num' }, `≈ ${ils(pe.totalIls!)} from `) : null,
      `${n} ${n === 1 ? 'charge' : 'charges'} (`, ...shown, n > 3 ? ', …' : '', '). ',
      h('span', { class: 'muted' }, 'Not in totals yet.'));
  }

  // Worth a second look
  const cuts = cut(md);
  const cutSection = h('section', { id: 'cut', class: 'cut-head' },
    h('h2', {}, 'Worth a second look'),
    h('p', { class: 'muted' }, 'Big one-offs, habits and your subscriptions this month.'),
    cuts.length
      ? h('div', { class: 'cut-grid' }, ...cuts.map((c) => h('button', { type: 'button', class: 'surface cut', onclick: () => drill(c) },
        h('span', { class: 'cut-top' }, h('span', { class: 'cut-name' }, h('bdi', {}, c.label)), KIND_LABEL[c.kind] ? h('span', { class: 'badge badge-kind' }, KIND_LABEL[c.kind]) : null),
        h('span', { class: 'cut-total num' }, ils(c.total)),
        h('span', { class: 'cut-detail muted' }, ...detailNodes(c.detail)))))
      : h('p', { class: 'muted' }, 'Nothing stands out this month.'));

  const extras = [worthCard(st, md), habitsCard(md), smallCard(md), weekdaysCard(st, md)].filter((c): c is HTMLElement => c !== null);
  return h('div', { class: 'overview' }, freshStartCard(st, md, fresh.partial), hero, recordRow, targetCard(st, month, s.total, fresh),
    planReviewCard(st, md, fresh.partial),
    h('div', { class: 'ov-cols' }, paceCard, splitCard), pending, cutSection,
    extras.length ? h('div', { class: 'home-cols' }, ...extras) : null);
}
