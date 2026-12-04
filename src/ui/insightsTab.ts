import { byCategory, cards, daily, monthly } from '../insights/breakdowns';
import { subs } from '../insights/cut';
import type { MonthData } from '../insights/prep';
import { summary } from '../insights/summary';
import { dayLabel, ils, monthLabel, pct } from '../lib/format';
import { dailyChart, GROUP_COLOR } from './charts';
import { chartSlot, h } from './dom';
import { setState, type State } from './store';

export function renderInsights(s: State, md: MonthData): HTMLElement {
  const sum = summary(md);
  if (!sum) return h('p', { class: 'muted' }, 'No transactions yet.');
  const cats = byCategory(md);
  const max = Math.max(1, ...cats.map((c) => c.total));

  const categories = h('section', { class: 'card', id: 'categories' }, h('h2', {}, 'Categories'),
    h('ul', { class: 'cats' }, ...cats.map((c, i) => h('li', {},
      h('button', { type: 'button', class: 'cat', id: `cat-${i}`, onclick: () => setState({ tab: 'transactions', category: c.category }) },
        h('span', { class: 'cat-name' }, h('i', { class: 'dot', style: `background:${GROUP_COLOR[c.group]}` }), h('bdi', {}, c.category)),
        h('span', { class: 'cat-val num' }, ils(c.total), ' ', h('em', { class: 'muted' }, pct(c.share))),
        h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(c.total / max) * 100}%;background:${GROUP_COLOR[c.group]}` })),
        h('span', { class: 'cat-who muted' },
          ...c.who.flatMap(([m, v], i) => [i ? ' · ' : '', h('bdi', {}, m), ` ${ils(v)}`]),
          c.delta ? h('span', { class: c.delta > 0 ? 'up' : 'down' }, `  ${c.delta > 0 ? '↑' : '↓'} ${ils(Math.abs(c.delta))}`) : null))))));

  const subRows = subs(md);
  const recurring = h('section', { class: 'card', id: 'recurring' }, h('h2', {}, 'Recurring charges'),
    h('p', { class: 'rec-head' }, h('span', { class: 'big2 num' }, ils(sum.recurringMonth)),
      h('span', { class: 'muted' }, ` a month · ${ils(sum.recurringYear)} a year if nothing changes`)),
    subRows.length
      ? h('ul', { class: 'subs' }, ...subRows.map((r) => h('li', { class: r.state },
        h('bdi', { class: 'n' }, r.merchant),
        h('span', { class: 'a num' }, r.amount !== null ? ils(r.amount) : (r.original ?? '')),
        r.state !== 'active' ? h('span', { class: 'tag' }, r.state) : null)))
      : h('p', { class: 'muted' }, 'No recurring charges this month.'));

  const days = daily(md);
  const topDays = [...days].filter((d) => d.total > 0).sort((a, b) => b.total - a.total).slice(0, 3);
  const byDay = h('section', { class: 'card', id: 'daily' }, h('h2', {}, 'Day by day'),
    h('p', { class: 'muted' }, 'What you spent each day. The three biggest days are labelled.'),
    chartSlot('chart tall', (w) => dailyChart(days, w)),
    h('ol', { class: 'topdays' }, ...topDays.map((d) => h('li', { class: 'muted' },
      h('b', { class: 'num' }, `${dayLabel(d.date)} · ${ils(d.total)}`),
      d.biggest ? h('span', {}, 'biggest: ', h('bdi', {}, d.biggest.merchant), ` ${ils(d.biggest.amount)}`) : null))));

  const months = monthly(s.tx);
  const mmax = Math.max(1, ...months.map((m) => m.total));
  const monthOverMonth = months.length > 1
    ? h('section', { class: 'card', id: 'monthly' }, h('h2', {}, 'Month over month'),
      h('ul', { class: 'months' }, ...months.map((m) => h('li', { class: m.month === md.month ? 'cur' : '' },
        h('span', {}, monthLabel(m.month)),
        h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(Math.max(0, m.total) / mmax) * 100}%` })),
        h('span', { class: 'num' }, ils(m.total))))))
    : h('p', { class: 'muted', id: 'monthly' }, "Month-to-month comparisons start once you add next month's export.");

  const perCard = h('section', { class: 'card', id: 'cards' }, h('h2', {}, 'Cards'),
    h('ul', { class: 'subs' }, ...cards(md).map((c) => h('li', {},
      h('span', { class: 'n' }, `•••• ${c.card}`), h('span', { class: 'a num' }, ils(c.total))))));

  return h('div', { class: 'grid' }, categories, h('div', { class: 'stack' }, recurring, perCard), byDay, monthOverMonth);
}
