import { BIG_ONE_OFF, habits, smallPurchases, weekdays, weekOfMonth } from '../insights/habits';
import type { MonthData } from '../insights/prep';
import { lastDataDay } from '../insights/stats';
import { ils, pct } from '../lib/format';
import { bdiList, h } from './dom';
import { setState, type State } from './store';

const RESET = { category: null, card: null, day: null, merchant: null, maxAmount: null, weekday: null, query: '' };
const go = (patch: Partial<State>) => setState({ ...RESET, ...patch, tab: 'transactions' });
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SMALL = 50;
/** Cell-sized amounts: ₪980, ₪1.2k. */
const short = (v: number) => (v >= 1000 ? `₪${(v / 1000).toFixed(1)}k` : ils(v));

/** Optional places you keep going back to, priced per year. */
export function habitsCard(md: MonthData): HTMLElement | null {
  const list = habits(md);
  if (!list.length) return null;
  return h('section', { class: 'card habits', id: 'habits' },
    h('h2', {}, 'Your habits, per year'),
    h('p', { class: 'muted' }, 'Places you went 3+ times this month, if every month looked like this one.'),
    h('ul', { class: 'habit-list' }, ...list.map((x) => h('li', {},
      h('button', { type: 'button', class: 'habit', onclick: () => go({ merchant: x.merchant }) },
        h('span', { class: 'habit-top' }, h('bdi', { class: 'habit-name' }, x.merchant), h('b', { class: 'num' }, `≈ ${ils(x.yearly)} a year`)),
        h('span', { class: 'muted small num' }, `${x.visits} visits · ${ils(x.total)} this month`),
        h('span', { class: 'habit-save small num' }, `One visit fewer a ${x.per} saves ≈ ${ils(x.saving)} a year`))))));
}

/** Purchases under ₪50 and what they add up to. */
export function smallCard(md: MonthData): HTMLElement | null {
  const s = smallPurchases(md, SMALL);
  if (s.count < 5) return null;
  return h('section', { class: 'card small-buys', id: 'small' },
    h('h2', {}, 'Small buys add up'),
    h('p', { class: 'small-big num' }, h('b', {}, ils(s.total)), ` from ${s.count} purchases under ${ils(SMALL)}`),
    h('p', { class: 'muted num' }, `That's ${pct(s.share)} of your month`,
      s.top.length ? h('span', {}, ', mostly ', ...bdiList(s.top.map((t) => t.merchant), ', ')) : null, '.'),
    h('button', { type: 'button', id: 'small-see', class: 'btn', onclick: () => go({ maxAmount: SMALL }) }, 'See them all'));
}

/** Which weekday costs you most, and (with history) which week of the month. */
export function weekdaysCard(st: State, md: MonthData): HTMLElement | null {
  if (lastDataDay(md) < 14) return null;
  const w = weekdays(md);
  if (!w.busiest) return null;
  const max = Math.max(...w.days.map((d) => d.avg));
  const weeks = weekOfMonth(st.tx, st.rules);
  let weekLine: string | null = null;
  if (weeks) {
    const diff = weeks[0].perDay - weeks[3].perDay;
    if (Math.abs(diff) >= 5) weekLine = `Across your months, the first week of a month runs ${ils(Math.abs(diff))} a day ${diff > 0 ? 'above' : 'below'} the last.`;
  }
  return h('section', { class: 'card weekdays', id: 'weekdays' },
    h('h2', {}, 'When you spend'),
    h('p', { class: 'num' }, `${DAY[w.busiest.weekday]}s cost you most: `, h('b', {}, ils(w.busiest.avg)), ` on an average ${DAY[w.busiest.weekday]}.`),
    h('div', { class: 'wd-strip', role: 'group', 'aria-label': 'Average spend by weekday. Choose a day to see its purchases.' },
      ...w.days.map((d) => h('button', {
        type: 'button', id: `wd-${d.weekday}`,
        class: `wd${d.weekday === w.busiest!.weekday ? ' busiest' : ''}`,
        style: `--a:${max ? (d.avg / max).toFixed(3) : 0}`,
        'aria-label': `${DAY[d.weekday]}, ${ils(d.avg)} on average`,
        onclick: () => go({ weekday: d.weekday }),
      }, h('span', { class: 'wd-l', 'aria-hidden': 'true' }, DAY[d.weekday][0]), h('span', { class: 'wd-v num', 'aria-hidden': 'true' }, short(d.avg))))),
    h('p', { class: 'muted small' }, `Everyday buys only: one-offs of ${ils(BIG_ONE_OFF)}+ and installments are left out.`, weekLine ? ` ${weekLine}` : ''));
}
