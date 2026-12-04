import * as d3 from 'd3';
import { calendar, type CalDay } from '../insights/calendar';
import type { MonthData } from '../insights/prep';
import { dayLabel, ils } from '../lib/format';
import { h } from './dom';
import { flame } from './icons';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Spending calendar" (Insights): a Sunday-first month grid shaded by spend, with stat chips. Tapping a day calls `onDay`. */
export function spendingCalendar(md: MonthData, onDay: (date: string) => void): HTMLElement {
  const cal = calendar(md);
  const spent = cal.days.filter((d) => !d.future && d.total > 0).map((d) => d.total);
  const level = spent.length ? d3.scaleQuantile<number>().domain(spent).range([1, 2, 3, 4]) : () => 1;
  const lead = cal.days.length ? cal.days[0].weekday : 0;

  const cell = (d: CalDay) => {
    const name = `${WEEKDAY_NAMES[d.weekday]} ${dayLabel(d.date)}`;
    if (d.future) return h('span', { class: 'cal-day future', title: `${name}: not here yet` }, h('span', { class: 'cal-n' }, d.day));
    const lv = d.total > 0 ? level(d.total) : d.count ? 1 : 0;
    const what = d.count ? `${ils(d.total)}, ${d.count} ${d.count === 1 ? 'purchase' : 'purchases'}` : d.total ? ils(d.total) : 'no card spending';
    return h('button', { type: 'button', class: `cal-day l${lv}`, 'aria-label': `${name}: ${what}`, onclick: () => onDay(d.date) },
      h('span', { class: 'cal-n num' }, d.day),
      d.total > 0 ? h('span', { class: 'cal-amt num' }, ils(d.total)) : null);
  };

  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  const chips = [
    h('li', { class: 'chip' }, h('b', { class: 'num' }, cal.noSpendDays), cal.noSpendDays === 1 ? ' no-card day' : ' no-card days'),
    cal.longestNoSpend.length ? h('li', { class: 'chip chip-streak' }, flame(), 'Longest streak: ', h('b', { class: 'num' }, days(cal.longestNoSpend.length))) : null,
    h('li', { class: 'chip' }, 'Longest without eating out: ', h('b', { class: 'num' }, days(cal.longestNoEatingOut))),
    cal.busiest ? h('li', { class: 'chip' }, 'Busiest: ', h('b', { class: 'num' }, `${dayLabel(cal.busiest.date)} ${ils(cal.busiest.total)}`)) : null,
  ];

  return h('section', { class: 'card ins-calendar', id: 'calendar' }, h('h2', {}, 'Spending calendar'),
    h('ul', { class: 'chips' }, ...chips),
    h('div', { class: 'cal' },
      h('div', { class: 'cal-grid cal-head', 'aria-hidden': 'true' }, ...WEEKDAYS.map((w) => h('span', {}, w))),
      h('div', { class: 'cal-grid' }, ...Array.from({ length: lead }, () => h('span', { class: 'cal-pad' })), ...cal.days.map(cell))),
    h('p', { class: 'cal-foot muted' },
      h('span', {}, 'No-card days only count your cards; cash isn’t here.'),
      h('span', { class: 'cal-key', 'aria-hidden': 'true' }, 'less', ...[0, 1, 2, 3, 4].map((l) => h('i', { class: `cal-day l${l}` })), 'more')));
}
