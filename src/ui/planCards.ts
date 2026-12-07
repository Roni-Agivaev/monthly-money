import { planReview } from '../insights/plan';
import { defaultMonth, type MonthData } from '../insights/prep';
import { addMonths } from '../insights/stats';
import { ils, monthLabel } from '../lib/format';
import { h } from './dom';
import { setState, type State } from './store';

const nameOf = (month: string) => monthLabel(month).split(' ')[0];

/** At a month's end, nudge toward planning the next one (the fresh-start moment). */
export function freshStartCard(st: State, md: MonthData, partial: boolean): HTMLElement | null {
  const latest = defaultMonth(st.tx);
  if (!latest || md.month !== latest || partial) return null;
  const next = addMonths(latest, 1);
  if (st.plans.some((p) => p.month === next)) return null;
  return h('section', { class: 'card fresh-start', id: 'fresh-start' },
    h('p', {}, h('b', {}, `${nameOf(next)} starts fresh.`), ' Plan it from your own numbers — about 2 minutes.'),
    h('button', { type: 'button', id: 'fresh-plan', class: 'btn-main small', onclick: () => { setState({ tab: 'plan' }); scrollTo(0, 0); } },
      `Plan ${nameOf(next)}`));
}

/** The selected month against its saved plan: the total and each pot. */
export function planReviewCard(st: State, md: MonthData, partial: boolean): HTMLElement | null {
  const plan = md.month ? st.plans.find((p) => p.month === md.month) : undefined;
  if (!plan) return null;
  const r = planReview(md, plan);
  const left = r.planned - r.spent;
  return h('section', { class: 'card plan-review', id: 'plan-review' },
    h('h2', {}, partial ? 'Your plan so far' : 'How the plan went'),
    h('p', { class: 'num' }, h('b', {}, ils(r.spent)), ` of the ${ils(r.planned)} you planned · `,
      left >= 0 ? h('span', {}, `${ils(left)} ${partial ? 'left' : 'under'}`) : h('span', { class: 'up' }, `${ils(-left)} over`)),
    r.pots.length ? h('ul', { class: 'pot-bars' }, ...r.pots.map((p) => {
      const over = p.spent > p.cap;
      const share = p.cap ? Math.min(p.spent / p.cap, 1) : 1;
      return h('li', {},
        h('span', { class: 'pot-top' }, h('bdi', { class: 'plan-name' }, p.category),
          h('span', { class: `num${over ? ' up' : ''}` }, `${ils(p.spent)} of ${ils(p.cap)}`)),
        h('span', { class: `pot-track${over ? ' over' : ''}`, role: 'img', 'aria-label': `${p.category}: ${ils(p.spent)} of a ${ils(p.cap)} cap${over ? ', over' : ''}` },
          h('span', { class: 'pot-fill', style: `width:${(share * 100).toFixed(1)}%` })));
    })) : null,
    r.extras.length ? h('ul', { class: 'review-extras muted small' }, ...r.extras.map((e) => h('li', {},
      'Extra: ', h('bdi', {}, e.name), ` ${ils(e.amount)}`,
      e.category && e.spent !== null ? h('span', {}, ' · ', h('bdi', {}, e.category), ` so far ${ils(e.spent)}`) : null))) : null);
}
