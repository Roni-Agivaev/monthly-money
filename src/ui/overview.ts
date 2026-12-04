import { daily, split } from '../insights/breakdowns';
import { cut, type DetailPart } from '../insights/cut';
import type { MonthData } from '../insights/prep';
import { summary } from '../insights/summary';
import { ils, money, monthLabel, pct } from '../lib/format';
import { GROUP_COLOR, pulseChart, ringChart } from './charts';
import { bdiList, chartSlot, h } from './dom';
import type { State } from './store';

const detailNodes = (parts: DetailPart[]) =>
  parts.map((p) => ('name' in p ? h('bdi', {}, p.name) : 'amount' in p ? ils(p.amount) : p.text));

const stat = (value: string, label: string) => h('span', {}, h('b', { class: 'num' }, value), ' ', label);

export function renderOverview(_s: State, md: MonthData): HTMLElement {
  const s = summary(md);
  if (!s) return h('p', { class: 'muted' }, 'No transactions yet.');
  const days = daily(md);
  const parts = split(md);
  const cuts = cut(md);

  const delta = s.delta === null || s.prevMonth === null ? null
    : h('p', { class: `delta ${s.delta > 0 ? 'up' : 'down'}` },
      `${s.delta > 0 ? '↑' : '↓'} ${ils(Math.abs(s.delta))} (${pct(Math.abs(s.deltaPct ?? 0))}) vs ${monthLabel(s.prevMonth)}`);

  const hero = h('section', { class: 'card hero', id: 'hero' },
    h('p', { class: 'kicker muted' }, monthLabel(s.month) + (s.partial ? ' · so far' : '')),
    h('p', { class: 'big num' }, ils(s.total)),
    delta,
    h('p', { class: 'meta muted' },
      stat(String(s.purchases), 'purchases'), stat(ils(s.avgPerDay), 'a day'),
      s.refunds ? stat(ils(s.refunds), 'refunded') : null),
    h('p', { class: 'lede' },
      h('b', {}, ils(s.optionalTotal)), `, ${pct(s.optionalShare)} of the month, was optional spending you control.`,
      s.topCategory
        ? h('span', {}, ' Your biggest category was ', h('b', {}, h('bdi', {}, s.topCategory)),
          s.topCategoryWho.length ? h('span', {}, ', mostly ', ...bdiList(s.topCategoryWho)) : null, '.')
        : null));

  const pending = s.pending.length
    ? h('p', { class: 'strip', id: 'pending' }, h('b', {}, 'Pending: '),
      ...s.pending.flatMap((p, i) => [i ? ' + ' : '', money(p.amount, p.currency), ' (', h('bdi', {}, p.merchant), ')']),
      " — not billed in shekels yet, so it isn't in any total.")
    : null;

  const pulse = h('section', { class: 'card', id: 'pulse' }, h('h2', {}, 'Month pulse'),
    chartSlot('chart', (w) => pulseChart(days, w)));

  const splitCard = h('section', { class: 'card', id: 'split' }, h('h2', {}, 'Month split'),
    h('div', { class: 'split' },
      chartSlot('ring', (w) => ringChart(parts, w)),
      h('ul', { class: 'legend' }, ...parts.map((p) => h('li', {},
        h('i', { class: 'dot', style: `background:${GROUP_COLOR[p.group]}` }), p.group,
        h('b', { class: 'num' }, ils(p.total)), h('em', { class: 'num muted' }, pct(p.share)))))));

  const cutSection = h('section', { id: 'cut', class: 'wide' },
    h('h2', {}, 'Where you could cut'),
    h('p', { class: 'muted' }, 'Your biggest optional purchases, repeat habits and recurring charges this month.'),
    cuts.length
      ? h('div', { class: 'cut-grid' }, ...cuts.map((c) => h('article', { class: 'card cut' },
        h('p', { class: 'kind muted' }, c.kind),
        h('h3', {}, h('bdi', {}, c.label)),
        h('p', { class: 'cut-total num' }, ils(c.total)),
        h('p', { class: 'muted' }, ...detailNodes(c.detail)))))
      : h('p', { class: 'muted' }, 'Nothing stands out this month.'));

  return h('div', { class: 'grid' }, hero, h('div', { class: 'stack' }, pulse, splitCard), pending, cutSection);
}
