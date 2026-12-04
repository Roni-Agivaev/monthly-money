import * as d3 from 'd3';
import type { MonthTotalRow } from '../insights/stats';
import { ils } from '../lib/format';
import type { Group } from '../types';
import { base, GROUP_COLOR, monthDate, shortMonth } from './charts';
import { h } from './dom';
import { addScrub } from './scrub';

/** Insights-only charts: category trend sparks, month-over-month bars and the installments steps. */

const monthYear = d3.utcFormat('%b %Y');
const shortMY = (month: string) => monthYear(monthDate(month));

/** Stack order, bottom to top. */
const STACK: Group[] = ['Essentials', 'Recurring', 'Optional'];

/**
 * A category's total in every saved month: a 72x22 line in its group colour with the selected month's dot.
 * The first and last month values are in the label, so the trend reads without the picture.
 */
export function trendSpark(points: { month: string; total: number }[], current: string, color: string, name: string): SVGSVGElement {
  const W = 72, H = 22, pad = 3;
  const first = points[0], last = points[points.length - 1];
  const label = `${name} by month: ${ils(first.total)} in ${shortMY(first.month)}, ${ils(last.total)} in ${shortMY(last.month)}`;
  const svg = base(W, H, label).attr('class', 'spark');
  svg.append('title').text(label);
  const x = d3.scaleLinear().domain([0, Math.max(1, points.length - 1)]).range([pad, W - pad]);
  const lo = Math.min(0, d3.min(points, (p) => p.total) ?? 0);
  const hi = Math.max(1, d3.max(points, (p) => p.total) ?? 1);
  const y = d3.scaleLinear().domain([lo, hi]).range([H - pad, pad]);
  const line = d3.line<{ total: number }>().x((_, i) => x(i)).y((p) => y(p.total));
  svg.append('path').attr('d', line(points) ?? '').attr('fill', 'none').style('stroke', color)
    .attr('stroke-width', 1.5).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
  const i = points.findIndex((p) => p.month === current);
  if (i >= 0) svg.append('circle').attr('cx', x(i)).attr('cy', y(points[i].total)).attr('r', 3.25)
    .style('fill', color).style('stroke', 'var(--card)').attr('stroke-width', 1.5);
  return svg.node()!;
}

export interface MonthBarsOptions {
  selected: string;
  /** The usual (median) month, drawn as a dashed rule. */
  usual: number | null;
  onPick: (month: string) => void;
  /** Stable id, so keyboard focus survives the re-render that picking a month causes. */
  id: string;
  /** Id of the visible hint that explains the keys. */
  hintId: string;
}

/**
 * "Month over month": stacked group bars, each labelled with its total. Tap, click, or ← → then Enter selects
 * a month. It is a slider for assistive tech: the value is the month under the rule.
 */
export function monthBars(rows: MonthTotalRow[], o: MonthBarsOptions, w: number): HTMLElement {
  const H = 220, m = { t: 24, r: o.usual !== null ? 46 : 6, b: 40, l: 6 };
  const x = d3.scaleBand<string>().domain(rows.map((r) => r.month)).range([m.l, w - m.r]).paddingInner(0.3).paddingOuter(0.15);
  const top = Math.max(1, d3.max(rows, (r) => r.total) ?? 0, o.usual ?? 0);
  const y = d3.scaleLinear().domain([0, top]).nice(4).range([H - m.b, m.t]);
  const bw = x.bandwidth();
  const compact = bw < 46;
  const fmt = (v: number) => (compact && Math.abs(v) >= 1000 ? `₪${d3.format('.1f')(v / 1000)}k` : ils(v));

  const label = 'Monthly totals: ' + rows.map((r) => `${shortMY(r.month)} ${ils(r.total)}${r.complete ? '' : ' so far'}`).join(', ')
    + (o.usual !== null ? `; usual ${ils(o.usual)}` : '');
  const svg = base(w, H, label).attr('id', o.id);
  svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--line)');

  // Paint order: usual rule, bars, then value labels (with a card-coloured halo) so the rule never crosses a label.
  const usual = svg.append('g');
  const bars = svg.append('g');
  const labels = svg.append('g');
  const axis = svg.append('g').attr('class', 'axis');
  for (const r of rows) {
    const sel = r.month === o.selected;
    const g = bars.append('g').attr('class', `mb-bar${sel ? ' sel' : ''}${r.complete ? '' : ' partial'}`);
    const x0 = x(r.month)!;
    let acc = 0;
    for (const grp of STACK) {
      const v = Math.max(0, r.byGroup[grp]);
      if (!v) continue;
      g.append('rect').attr('x', x0).attr('width', bw).attr('y', y(acc + v)).attr('height', Math.max(0, y(acc) - y(acc + v)))
        .style('fill', GROUP_COLOR[grp]).style('stroke', 'var(--card)').attr('stroke-width', 1);
      acc += v;
    }
    if (!r.complete) g.append('rect').attr('class', 'mb-outline').attr('x', x0 + 0.75).attr('width', bw - 1.5)
      .attr('y', y(acc) + 0.75).attr('height', Math.max(0, y(0) - y(acc) - 1.5));
    // A label whose text box would sit on the usual rule moves just above it.
    let ly = y(Math.max(0, r.total)) - 6;
    if (o.usual !== null && ly > y(o.usual) - 4 && ly - 11 < y(o.usual) + 4) ly = y(o.usual) - 5;
    labels.append('text').attr('class', `anno halo${sel ? '' : ' muted'}`).attr('text-anchor', 'middle')
      .attr('x', x0 + bw / 2).attr('y', ly).text(fmt(r.total));
    axis.append('text').attr('class', sel ? 'mb-sel' : null).attr('text-anchor', 'middle').attr('x', x0 + bw / 2).attr('y', H - m.b + 16)
      .text(shortMonth(monthDate(r.month)));
    if (!r.complete) axis.append('text').attr('text-anchor', 'middle').attr('x', x0 + bw / 2).attr('y', H - m.b + 30).text('so far');
  }

  if (o.usual !== null) {
    usual.append('line').attr('class', 'mb-usual').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(o.usual)).attr('y2', y(o.usual));
    usual.append('text').attr('class', 'anno muted').attr('x', w - m.r + 6).attr('y', y(o.usual) + 4).text('usual');
  }

  const text = (r: MonthTotalRow) => `${shortMY(r.month)} · ${ils(r.total)}${r.complete ? '' : ' so far'}`;
  const readout = h('p', { class: 'readout num' });
  const show = (r: MonthTotalRow) => {
    readout.replaceChildren(h('b', {}, shortMY(r.month)), ` · ${ils(r.total)}${r.complete ? '' : ' so far'}`,
      ...STACK.slice().reverse().map((g) => ` · ${g.toLowerCase()} ${ils(r.byGroup[g])}`));
    svg.attr('aria-valuenow', rows.indexOf(r)).attr('aria-valuetext', text(r));
  };
  const start = Math.max(0, rows.findIndex((r) => r.month === o.selected));
  let at = start;
  addScrub(svg, {
    xs: rows.map((r) => x(r.month)! + bw / 2), top: m.t - 8, bottom: H - m.b, start,
    show: (i) => { if (i !== null) at = i; show(rows[i ?? start]); },
  });
  svg.classed('mb', true)
    .attr('role', 'slider').attr('aria-label', 'Month').attr('aria-describedby', o.hintId)
    .attr('aria-valuemin', 0).attr('aria-valuemax', rows.length - 1).attr('aria-roledescription', 'month picker')
    .on('click', () => o.onPick(rows[at].month))
    .on('keydown.pick', (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onPick(rows[at].month); } });
  svg.insert('desc', ':first-child').text(label);
  show(rows[start]);
  return h('div', {}, readout, svg.node()!);
}

const yearOf = (month: string) => month.slice(0, 4);
const monthYY = d3.utcFormat('%b %y');

/** "Installments ahead": what plans still take in each of the next 12 months. Values are labelled where they step. */
export function installmentSteps(ahead: { month: string; total: number }[], w: number): SVGSVGElement {
  const H = 116, m = { t: 20, r: 2, b: 20, l: 2 };
  const x = d3.scaleBand<string>().domain(ahead.map((a) => a.month)).range([m.l, w - m.r]).padding(0.2);
  const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(ahead, (a) => a.total) ?? 1)]).range([H - m.b, m.t]);
  const steps = ahead.filter((a, i) => a.total > 0 && (i === 0 || a.total !== ahead[i - 1].total));
  const end = ahead.find((a) => a.total === 0);
  const label = 'Installments ahead: ' + steps.map((a) => `${ils(a.total)} from ${shortMY(a.month)}`).join(', ')
    + (end ? `; nothing from ${shortMY(end.month)}` : '');
  const svg = base(w, H, label);
  svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--line)');
  svg.append('g').selectAll('rect').data(ahead.filter((a) => a.total > 0)).join('rect')
    .attr('x', (a) => x(a.month)!).attr('width', x.bandwidth()).attr('y', (a) => y(a.total)).attr('height', (a) => y(0) - y(a.total))
    .attr('rx', 2).style('fill', 'var(--violet)');
  let lastX = -Infinity;
  for (const a of steps) {
    const cx = x(a.month)! + x.bandwidth() / 2;
    if (cx - lastX < 40) continue;
    lastX = cx;
    svg.append('text').attr('class', 'anno').attr('text-anchor', cx < 24 ? 'start' : 'middle')
      .attr('x', cx < 24 ? x(a.month)! : cx).attr('y', y(a.total) - 6).text(ils(a.total));
  }
  // Every third month is labelled; the year shows on the first label and wherever it changes ("Dec 26", "Mar 27").
  const ticks = ahead.filter((_, i) => i % 3 === 0);
  svg.append('g').attr('class', 'axis').selectAll('text').data(ticks).join('text')
    .attr('x', (a) => x(a.month)! + x.bandwidth() / 2).attr('y', H - 4).attr('text-anchor', 'middle')
    .text((a, i) => (i === 0 || yearOf(a.month) !== yearOf(ticks[i - 1].month) ? monthYY(monthDate(a.month)) : shortMonth(monthDate(a.month))));
  return svg.node()!;
}
