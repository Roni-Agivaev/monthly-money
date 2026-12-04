import * as d3 from 'd3';
import type { SplitRow } from '../insights/breakdowns';
import { addMonths, type Pace, type PacePoint } from '../insights/stats';
import { dayLabel, ils, pct } from '../lib/format';
import type { Group } from '../types';
import { h } from './dom';
import { addScrub } from './scrub';

export const GROUP_COLOR: Record<Group, string> = {
  Optional: 'var(--violet)',
  Recurring: 'var(--teal)',
  Essentials: 'var(--gold)',
};

export function base(w: number, h: number, label: string) {
  return d3.create('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('width', w).attr('height', h)
    .attr('role', 'img').attr('aria-label', label);
}

export const shortMonth = d3.utcFormat('%b');
const longMonth = d3.utcFormat('%B');
export const monthDate = (month: string): Date => new Date(month + '-01T00:00:00Z');
const isoDay = (month: string, day: number) => `${month}-${String(day).padStart(2, '0')}`;
const valueOn = (pts: PacePoint[] | null, day: number): number | null => (pts && day >= 1 && day <= pts.length ? pts[day - 1].value : null);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Months whose pace line has already drawn in: the entrance plays once per month per visit. */
const drawn = new Set<string>();

/** "Your month so far": cumulative spend vs the typical month and last month, with a scrubbing readout. */
export function paceChart(p: Pace, month: string, w: number): HTMLElement {
  const H = 196, m = { t: 30, r: 14, b: 26, l: 14 };
  const dim = p.daysInMonth;
  const prev = addMonths(month, -1);
  const fit = (pts: PacePoint[] | null) => pts?.filter((d) => d.day <= dim) ?? null;
  const now = p.thisMonth, typ = fit(p.typical), last = fit(p.lastMonth);

  const x = d3.scaleLinear().domain([1, dim]).range([m.l, w - m.r]);
  const top = d3.max([...now, ...(typ ?? []), ...(last ?? [])], (d) => d.value) ?? 0;
  const y = d3.scaleLinear().domain([0, Math.max(1, top)]).nice(4).range([H - m.b, m.t]);

  const endDay = p.lastDay;
  const label = [
    endDay ? `Spent ${ils(p.atDay.thisMonth)} by ${dayLabel(isoDay(month, endDay))}` : 'No charges yet this month',
    p.atDay.typical !== null && endDay ? `typical ${ils(p.atDay.typical)} by that day` : null,
    p.atDay.lastMonth !== null && endDay ? `${longMonth(monthDate(prev))} ${ils(p.atDay.lastMonth)}` : null,
  ].filter(Boolean).join('; ');

  const svg = base(w, H, label);
  const line = d3.line<PacePoint>().x((d) => x(d.day)).y((d) => y(d.value)).curve(d3.curveMonotoneX);

  // Faint value grid, labelled at the left so the scale is readable without hovering.
  const grid = svg.append('g').attr('class', 'axis');
  for (const v of y.ticks(3).filter((v) => v > 0)) {
    grid.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(v)).attr('y2', y(v)).style('stroke', 'var(--line)');
    grid.append('text').attr('x', m.l).attr('y', y(v) - 4).text(ils(v));
  }
  svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--line)');

  if (last) svg.append('path').attr('d', line(last) ?? '').attr('fill', 'none').style('stroke', 'var(--teal)')
    .attr('stroke-width', 2).attr('stroke-linecap', 'round').attr('stroke-dasharray', '0.5 4.5');
  if (typ) svg.append('path').attr('d', line(typ) ?? '').attr('fill', 'none').style('stroke', 'var(--muted)')
    .attr('stroke-width', 1.75).attr('stroke-dasharray', '5 4');

  const labels = svg.append('g');
  if (now.length) {
    const grad = svg.append('defs').append('linearGradient').attr('id', 'pace-fill').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    grad.append('stop').attr('offset', 0).style('stop-color', 'var(--violet)').attr('stop-opacity', 0.24);
    grad.append('stop').attr('offset', 1).style('stop-color', 'var(--violet)').attr('stop-opacity', 0);
    const reveal = svg.select('defs').append('clipPath').attr('id', 'pace-clip').append('rect')
      .attr('x', 0).attr('y', 0).attr('height', H).attr('width', w);
    const g = svg.append('g').attr('clip-path', 'url(#pace-clip)');
    const area = d3.area<PacePoint>().x((d) => x(d.day)).y0(y(0)).y1((d) => y(d.value)).curve(d3.curveMonotoneX);
    g.append('path').attr('d', area(now) ?? '').attr('fill', 'url(#pace-fill)');
    g.append('path').attr('d', line(now) ?? '').attr('fill', 'none').style('stroke', 'var(--violet)')
      .attr('stroke-width', 2.75).attr('stroke-linecap', 'round');
    g.append('circle').attr('cx', x(endDay)).attr('cy', y(p.atDay.thisMonth)).attr('r', 4.5)
      .style('fill', 'var(--violet)').style('stroke', 'var(--card)').attr('stroke-width', 2);

    if (!drawn.has(month) && !reduceMotion()) {
      reveal.attr('width', 0).transition().duration(600).ease(d3.easeExpOut).attr('width', w);
      labels.attr('opacity', 0).transition().delay(420).duration(180).attr('opacity', 1);
    }
    drawn.add(month);
  }

  // End labels: this month's value and date, and "usual" at the end of the typical curve. Nudged apart if they meet.
  type Lab = { x: number; y: number; text: string; cls: string };
  const labs: Lab[] = [];
  if (now.length) labs.push({ x: x(endDay), y: y(p.atDay.thisMonth) - 12, text: `${ils(p.atDay.thisMonth)} · ${dayLabel(isoDay(month, endDay))}`, cls: 'anno' });
  if (typ?.length) labs.push({ x: x(typ.length), y: y(typ[typ.length - 1].value) - 10, text: `usual ${ils(typ[typ.length - 1].value)}`, cls: 'anno muted' });
  if (labs.length === 2 && Math.abs(labs[0].y - labs[1].y) < 16) {
    const [hi, lo] = labs[0].y <= labs[1].y ? [labs[0], labs[1]] : [labs[1], labs[0]];
    const gap = 16 - (lo.y - hi.y);
    hi.y -= gap / 2; lo.y += gap / 2;
  }
  for (const l of labs) {
    const anchor = l.x > w * 0.55 ? 'end' : 'start';
    labels.append('text').attr('class', `${l.cls} halo`).attr('text-anchor', anchor)
      .attr('x', anchor === 'end' ? Math.min(l.x, w - m.r) : l.x).attr('y', Math.max(12, l.y)).text(l.text);
  }

  const ticks = [...new Set([1, 8, 15, 22, dim])].filter((d) => d <= dim && (d === dim || dim - d >= 4));
  svg.append('g').attr('class', 'axis').selectAll('text').data(ticks).join('text')
    .attr('x', (d) => x(d)).attr('y', H - 6)
    .attr('text-anchor', (d) => (d === 1 ? 'start' : d === dim ? 'end' : 'middle'))
    .text((d) => dayLabel(isoDay(month, d)));

  // Readout: defaults to the last day with data, follows the scrub otherwise.
  // The visible readout follows every move; the live region only speaks on keyboard moves and pointerup.
  const prevShort = shortMonth(monthDate(prev));
  const readout = h('p', { class: 'readout num' });
  const live = h('span', { class: 'sr-only', 'aria-live': 'polite' });
  const show = (day: number, announce: boolean) => {
    const v = day <= endDay ? valueOn(now, day) : null;
    const t = valueOn(typ, day), l = valueOn(last, day);
    readout.replaceChildren(h('b', {}, dayLabel(isoDay(month, day))),
      v !== null ? ` · ${ils(v)}` : '',
      t !== null ? ` · usual ${ils(t)}` : '',
      l !== null ? ` · ${prevShort} ${ils(l)}` : '');
    if (announce) live.textContent = readout.textContent;
  };
  const days = d3.range(1, dim + 1);
  const fallback = Math.max(1, endDay);
  show(fallback, false);
  addScrub(svg, {
    xs: days.map((d) => x(d)), top: m.t - 6, bottom: H - m.b, start: fallback - 1,
    show: (i, announce) => show(i === null ? fallback : days[i], announce),
  });

  return h('div', {}, readout, live, svg.node()!);
}

/** The month split ring. The centre carries one share (e.g. 14% "fun stuff"), not the total. */
export function ringChart(parts: SplitRow[], size: number, centre: { value: string; label: string }): SVGSVGElement {
  const r = size / 2;
  const svg = base(size, size, parts.map((p) => `${p.group} ${ils(p.total)} (${pct(p.share)})`).join(', '));
  const g = svg.append('g').attr('transform', `translate(${r},${r})`);
  const pie = d3.pie<SplitRow>().value((p) => Math.max(0, p.total)).sort(null).padAngle(0.03);
  const arc = d3.arc<d3.PieArcDatum<SplitRow>>().innerRadius(r * 0.7).outerRadius(r - 2).cornerRadius(4);
  g.selectAll('path').data(pie(parts)).join('path')
    .attr('d', (d) => arc(d) ?? '').style('fill', (d) => GROUP_COLOR[d.data.group]);
  g.append('text').attr('class', 'ring-value').attr('text-anchor', 'middle').attr('y', 2).text(centre.value);
  g.append('text').attr('class', 'ring-label').attr('text-anchor', 'middle').attr('y', 20).text(centre.label);
  return svg.node()!;
}

