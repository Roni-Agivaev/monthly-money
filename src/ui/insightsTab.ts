import './insights.css';
import * as d3 from 'd3';
import { isUnmappedCategory } from '../domain/classify';
import { byCategory } from '../insights/breakdowns';
import { calendar, records, type CalDay, type RecordItem } from '../insights/calendar';
import type { MonthData } from '../insights/prep';
import { installments, installmentsAhead, recurring, type RecurringItem } from '../insights/recurring';
import { basketMovers, categoryTrends, freshness, monthTotals, topMovers, typical } from '../insights/stats';
import { summary } from '../insights/summary';
import { dayLabel, ils, pct } from '../lib/format';
import type { Group } from '../types';
import { GROUP_COLOR, installmentSteps, monthBars, trendSpark } from './charts';
import { chartSlot, h } from './dom';
import { arrowDown, arrowUp, flame, sparkle, trophy } from './icons';
import { setState, type State } from './store';

const GROUP_LABEL: [Group, string][] = [['Optional', 'Optional'], ['Recurring', 'Recurring'], ['Essentials', 'Essentials']];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const monthYear = d3.utcFormat('%b %Y');
const monthName = d3.utcFormat('%B');
const shortMY = (month: string) => monthYear(new Date(month + '-01T00:00:00Z'));
const nameOf = (month: string) => monthName(new Date(month + '-01T00:00:00Z'));
const signed = (v: number) => `${v < 0 ? '−' : '+'}${ils(Math.abs(v))}`;
/** A signed amount in brackets that never breaks across lines. */
const paren = (v: number) => h('span', { class: 'nowrap' }, `(${signed(v)})`);

/** Open Transactions with exactly one drill-down filter on. */
function drill(patch: { category?: string; day?: string }): void {
  setState({ category: null, card: null, day: null, merchant: null, query: '', ...patch, tab: 'transactions' });
}

const dot = (g: Group) => h('i', { class: 'dot', style: `background:${GROUP_COLOR[g]}` });

function section(id: string, title: string, cls: string, ...kids: (Node | string | null)[]): HTMLElement {
  return h('section', { class: `${cls} ins-${id}`, id }, h('h2', {}, title), ...kids);
}

/** Arrow icon + signed amount, coloured bad when up and ok when down. */
function delta(v: number): HTMLElement {
  return h('span', { class: `ins-delta ${v > 0 ? 'up' : 'down'}` }, v > 0 ? arrowUp() : arrowDown(), ils(Math.abs(v)));
}

// 1. Plot twists
function plotTwists(st: State, md: MonthData, month: string, partial: boolean, lastDay: number): HTMLElement {
  const movers = topMovers(st.tx, st.rules, month);
  if (!movers.length) {
    const early = md.months.indexOf(month) < 1;
    return section('twists', 'Plot twists', 'card',
      h('p', { class: 'muted ins-empty' }, early ? 'Plot twists show up once you have 2+ months.' : 'No big swings this month. Every category stayed close to usual.'));
  }
  const max = Math.max(...movers.map((m) => Math.abs(m.delta)));
  return section('twists', 'Plot twists', 'card',
    h('p', { class: 'muted ins-intro' }, partial
      ? `Categories that moved most, against the same ${lastDay} days of your usual month.`
      : 'Categories that moved most against your usual month.'),
    h('ul', { class: 'ins-list' }, ...movers.map((m) => h('li', {},
      h('button', { type: 'button', class: 'ins-row twist', onclick: () => drill({ category: m.category }) },
        h('span', { class: 'ins-name' }, dot(m.group), h('bdi', {}, m.category)),
        h('span', { class: 'ins-val num' }, h('b', { class: m.delta > 0 ? 'up' : 'down' }, signed(m.delta)), ` vs usual (${ils(m.usual)})`),
        h('span', { class: 'diverge', 'aria-hidden': 'true' },
          h('span', {
            class: `diverge-bar ${m.delta < 0 ? 'neg' : 'pos'}`,
            style: `width:${(Math.abs(m.delta) / max) * 50}%;background:${GROUP_COLOR[m.group]}`,
          })))))));
}

// 2. More trips or bigger baskets?
function baskets(md: MonthData, partial: boolean): HTMLElement | null {
  const rows = basketMovers(md);
  if (!rows.length || !md.prevMonth) return null;
  const scale = Math.max(...rows.map((r) => Math.max(Math.max(0, r.fromVisits) + Math.max(0, r.fromBasket), Math.max(0, -r.fromVisits) + Math.max(0, -r.fromBasket))));
  type VBRow = (typeof rows)[number];
  const trips = (n: number) => `${n} ${n === 1 ? 'trip' : 'trips'}`;
  /** "4 more trips (+₪900) and ₪12 bigger baskets (+₪174)", dropping a part that did not move. */
  const explain = (r: VBRow): (Node | string)[] => {
    if (!r.visitsNow) return [`none this month, after ${trips(r.visitsPrev)} in ${nameOf(md.prevMonth!)}`];
    const n = r.visitsNow - r.visitsPrev;
    const d = r.avgNow - r.avgPrev;
    const tripPart = n ? [`${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'} ${n === 1 || n === -1 ? 'trip' : 'trips'} `, paren(r.fromVisits)] : null;
    const basketPart = Math.abs(d) >= 1 ? [`${ils(Math.abs(d))} ${d > 0 ? 'bigger' : 'smaller'} baskets `, paren(r.fromBasket)] : null;
    if (tripPart && basketPart) return [...tripPart, ' and ', ...basketPart];
    if (tripPart) return [...tripPart, ', baskets about the same'];
    if (basketPart) return [`the same ${trips(r.visitsNow)}, `, ...basketPart];
    return ['about the same'];
  };
  // Two parts on a zero-centred track: increases grow right, decreases grow left, each stacked from the centre.
  const bar = (r: VBRow) => {
    const parts = [{ v: r.fromVisits, cls: 'trips' }, { v: r.fromBasket, cls: 'basket' }];
    const side = (sign: 1 | -1) => {
      let off = 0;
      return parts.filter((p) => p.v * sign > 0).map((p) => {
        const wpct = (Math.abs(p.v) / scale) * 50;
        const el = h('span', { class: `vb-part ${p.cls}`, style: `${sign > 0 ? 'left' : 'right'}:${50 + off}%;width:${wpct}%` });
        off += wpct;
        return el;
      });
    };
    return h('span', { class: 'diverge vb', 'aria-hidden': 'true' }, ...side(1), ...side(-1));
  };
  return section('baskets', 'More trips or bigger baskets?', 'card',
    h('p', { class: 'muted ins-intro' }, `${partial ? 'This month so far' : 'This month'} against ${nameOf(md.prevMonth)}.`),
    h('ul', { class: 'legend-inline', 'aria-hidden': 'true' },
      h('li', {}, h('i', { class: 'vb-key trips' }), 'More or fewer trips'),
      h('li', {}, h('i', { class: 'vb-key basket' }), 'Basket size')),
    h('ul', { class: 'ins-list' }, ...rows.map((r) => h('li', {},
      h('button', { type: 'button', class: 'ins-row vb-row', onclick: () => drill({ category: r.category }) },
        h('span', { class: 'vb-text' }, h('b', {}, h('bdi', {}, r.category), ' ', h('span', { class: 'num nowrap' }, signed(r.delta))),
          ' = ', h('span', { class: 'num' }, ...explain(r))),
        bar(r))))));
}

// 3. Categories
function categories(st: State, md: MonthData, month: string): HTMLElement {
  const cats = byCategory(md);
  const trends = categoryTrends(st.tx, st.rules);
  const max = Math.max(1, ...cats.map((c) => c.total));
  return section('categories', 'Categories', 'card',
    h('ul', { class: 'legend-inline', 'aria-label': 'Groups' }, ...GROUP_LABEL.map(([g, l]) => h('li', {}, dot(g), l))),
    cats.length ? h('ul', { class: 'ins-list' }, ...cats.map((c) => {
      const trend = trends.get(c.category);
      return h('li', {},
        h('button', { type: 'button', class: 'ins-row cat-row', onclick: () => drill({ category: c.category }) },
          h('span', { class: 'ins-name' }, dot(c.group), h('bdi', {}, c.category),
            isUnmappedCategory({ category: c.category, category_he: '' }) ? h('span', { class: 'badge badge-new' }, sparkle(), 'new category') : null),
          h('span', { class: 'ins-val num' }, h('b', {}, ils(c.total)), h('span', { class: 'muted' }, ` · ${pct(c.share)}`),
            c.delta !== null && Math.abs(c.delta) >= 1 ? h('span', { class: 'muted' }, ' · ') : null,
            c.delta !== null && Math.abs(c.delta) >= 1 ? delta(c.delta) : null),
          h('span', { class: 'cat-marks' },
            h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(c.total / max) * 100}%;background:${GROUP_COLOR[c.group]}` })),
            trend && trend.length > 1 ? trendSpark(trend, month, GROUP_COLOR[c.group], c.category) : null),
          h('span', { class: 'cat-who muted' }, ...c.who.flatMap(([m, v], i) => [i ? ' · ' : '', h('bdi', {}, m), ` ${ils(v)}`]))));
    })) : h('p', { class: 'muted' }, 'No spending yet this month.'));
}

// 4. Spending calendar
function spendingCalendar(md: MonthData): HTMLElement {
  const cal = calendar(md);
  const spent = cal.days.filter((d) => !d.future && d.total > 0).map((d) => d.total);
  const level = spent.length ? d3.scaleQuantile<number>().domain(spent).range([1, 2, 3, 4]) : () => 1;
  const lead = cal.days.length ? cal.days[0].weekday : 0;

  const cell = (d: CalDay) => {
    const name = `${WEEKDAY_NAMES[d.weekday]} ${dayLabel(d.date)}`;
    if (d.future) return h('span', { class: 'cal-day future', title: `${name}: not here yet` }, h('span', { class: 'cal-n' }, d.day));
    const lv = d.total > 0 ? level(d.total) : d.count ? 1 : 0;
    const what = d.count ? `${ils(d.total)}, ${d.count} ${d.count === 1 ? 'purchase' : 'purchases'}` : d.total ? ils(d.total) : 'no card spending';
    return h('button', { type: 'button', class: `cal-day l${lv}`, 'aria-label': `${name}: ${what}`, onclick: () => drill({ day: d.date }) },
      h('span', { class: 'cal-n num' }, d.day),
      d.total > 0 ? h('span', { class: 'cal-amt num' }, ils(d.total)) : null);
  };

  const chips = [
    h('li', { class: 'chip' }, h('b', { class: 'num' }, cal.noSpendDays), cal.noSpendDays === 1 ? ' no-card day' : ' no-card days'),
    cal.longestNoSpend.length ? h('li', { class: 'chip chip-streak' }, flame(), 'Longest streak: ', h('b', { class: 'num' }, `${cal.longestNoSpend.length} ${cal.longestNoSpend.length === 1 ? 'day' : 'days'}`)) : null,
    h('li', { class: 'chip' }, 'Longest without eating out: ', h('b', { class: 'num' }, `${cal.longestNoEatingOut} ${cal.longestNoEatingOut === 1 ? 'day' : 'days'}`)),
    cal.busiest ? h('li', { class: 'chip' }, 'Busiest: ', h('b', { class: 'num' }, `${dayLabel(cal.busiest.date)} ${ils(cal.busiest.total)}`)) : null,
  ];

  return section('calendar', 'Spending calendar', 'card',
    h('ul', { class: 'chips' }, ...chips),
    h('div', { class: 'cal' },
      h('div', { class: 'cal-grid cal-head', 'aria-hidden': 'true' }, ...WEEKDAYS.map((w) => h('span', {}, w))),
      h('div', { class: 'cal-grid' }, ...Array.from({ length: lead }, () => h('span', { class: 'cal-pad' })), ...cal.days.map(cell))),
    h('p', { class: 'cal-foot muted' },
      h('span', {}, 'No-card days only count your cards; cash isn’t here.'),
      h('span', { class: 'cal-key', 'aria-hidden': 'true' }, 'less', ...[0, 1, 2, 3, 4].map((l) => h('i', { class: `cal-day l${l}` })), 'more')));
}

// 5. Bills & subscriptions
function recurringBadges(r: RecurringItem): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (r.state === 'new') out.push(h('span', { class: 'badge badge-new' }, sparkle(), 'New'));
  if (r.state === 'stopped') out.push(h('span', { class: 'badge badge-muted' }, 'Stopped'));
  if (r.state === 'pending') out.push(h('span', { class: 'badge badge-muted' }, 'Pending'));
  if (r.state === 'due') out.push(h('span', { class: 'badge badge-muted' }, 'Not billed yet'));
  if (r.priceChange !== null) out.push(r.priceChange > 0
    ? h('span', { class: 'badge badge-up' }, arrowUp(), `Price up ${ils(r.priceChange)}`)
    : h('span', { class: 'badge badge-down' }, arrowDown(), `Price down ${ils(-r.priceChange)}`));
  return out;
}

function bills(st: State, md: MonthData, month: string): HTMLElement {
  const sum = summary(md)!;
  const items = recurring(st.tx, st.rules, month);
  const amount = (r: RecurringItem) => r.amount !== null ? h('b', { class: 'num' }, ils(r.amount))
    : r.original ? h('span', { class: 'num muted' }, h('bdi', {}, r.original))
    : r.prevAmount !== null ? h('span', { class: 'num muted' }, `was ${ils(r.prevAmount)}`) : h('span', {});
  const group = (kind: RecurringItem['kind'], title: string) => {
    const rows = items.filter((r) => r.kind === kind);
    return rows.length ? h('div', { class: 'rec-group' }, h('h3', {}, title),
      h('ul', { class: 'ins-list' }, ...rows.map((r) => h('li', { class: `rec-row${r.state === 'stopped' ? ' stopped' : ''}` },
        h('span', { class: 'rec-name' }, h('bdi', {}, r.merchant)), amount(r),
        h('span', { class: 'rec-badges' }, ...recurringBadges(r)))))) : null;
  };
  return section('recurring', 'Bills & subscriptions', 'surface',
    h('p', { class: 'rec-total num' }, h('b', {}, ils(sum.recurringMonth)), ' a month', h('span', { class: 'muted' }, ` · ${ils(sum.recurringYear)} a year`)),
    items.length ? h('div', { class: 'rec-groups' }, group('Bill', 'Bills'), group('Subscription', 'Subscriptions'))
      : h('p', { class: 'muted' }, 'No bills or subscriptions this month.'));
}

// 6. Installments ahead
function installmentsAheadSection(st: State, month: string): HTMLElement | null {
  const list = installments(st.tx, month);
  if (!list.length) return null;
  const owed = list.reduce((s, x) => s + x.owed, 0);
  return section('installments', 'Installments ahead', 'surface',
    h('p', { class: 'rec-total num' }, h('b', {}, ils(owed)), h('span', { class: 'muted' }, ' still to pay')),
    chartSlot('chart inst-chart', (w) => installmentSteps(installmentsAhead(list), w)),
    h('ul', { class: 'ins-list' }, ...list.map((x) => h('li', { class: 'inst-row' },
      h('span', { class: 'rec-name' }, h('bdi', {}, x.merchant)),
      h('span', { class: 'num' }, h('b', {}, ils(x.amount)), h('span', { class: 'muted' }, ' a month')),
      h('span', { class: 'inst-meta muted num' }, `payment ${x.paymentNo} of ${x.of} · ${ils(x.owed)} left · ends ${shortMY(x.endsMonth)}`)))));
}

// 7. Month over month
function monthOverMonth(st: State, month: string): HTMLElement {
  const all = monthTotals(st.tx, st.rules);
  if (all.length < 2) {
    return section('monthly', 'Month over month', 'card', h('p', { class: 'muted ins-empty' }, 'Month-to-month comparisons start once you add next month’s export.'));
  }
  // At most 12 bars, always including the selected month.
  const sel = Math.max(0, all.findIndex((m) => m.month === month));
  const start = Math.min(Math.max(0, all.length - 12), sel);
  const rows = all.slice(start, start + 12);
  const ty = typical(st.tx, st.rules, month);
  return section('monthly', 'Month over month', 'card',
    h('ul', { class: 'legend-inline', 'aria-hidden': 'true' },
      ...GROUP_LABEL.map(([g, l]) => h('li', {}, dot(g), l)),
      ty ? h('li', {}, h('i', { class: 'swatch usual' }), 'Usual ', h('span', { class: 'num' }, ils(ty.median))) : null),
    chartSlot('chart mb-chart', (w) => monthBars(rows, { selected: month, usual: ty?.median ?? null, onPick: (m) => setState({ month: m }) }, w)),
    h('p', { class: 'muted ins-hint' }, 'Tap a month to open it.'));
}

// 8. Hall of fame
function hallOfFame(st: State, month: string): HTMLElement | null {
  const list = records(st.tx, st.rules, month);
  if (!list.length) return null;
  const detail = (r: RecordItem) => r.name && r.detail.startsWith(r.name)
    ? [h('bdi', {}, r.name), r.detail.slice(r.name.length)] : [r.detail];
  return section('fame', 'Hall of fame', 'surface',
    h('ul', { class: 'ins-list' }, ...list.map((r) => h('li', { class: `fame-row${r.isNew ? ' is-new' : ''}` },
      h('span', { class: 'fame-label' }, r.isNew ? trophy() : null, r.label),
      h('b', { class: 'num fame-val' }, r.value),
      h('span', { class: 'muted fame-detail' }, ...detail(r)),
      r.isNew ? h('span', { class: 'badge badge-record' }, 'New') : null))));
}

export function renderInsights(st: State, md: MonthData): HTMLElement {
  if (!md.month || !summary(md)) return h('p', { class: 'muted' }, 'No transactions yet.');
  const month = md.month;
  const fresh = freshness(md);

  // Two columns from 960px; on phones the columns dissolve and `order` restores the reading order.
  return h('div', { class: 'ins' },
    h('div', { class: 'ins-col' },
      plotTwists(st, md, month, fresh.partial, fresh.lastDay),
      baskets(md, fresh.partial),
      categories(st, md, month)),
    h('div', { class: 'ins-col' },
      spendingCalendar(md),
      bills(st, md, month),
      installmentsAheadSection(st, month),
      monthOverMonth(st, month),
      hallOfFame(st, month)));
}
