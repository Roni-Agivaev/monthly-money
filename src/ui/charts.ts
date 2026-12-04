import * as d3 from 'd3';
import type { SplitRow } from '../insights/breakdowns';
import { addMonths, type MonthTotalRow, type Pace, type PacePoint } from '../insights/stats';
import { dayLabel, ils, pct } from '../lib/format';
import type { Group } from '../types';
import { h } from './dom';

export const GROUP_COLOR: Record<Group, string> = {
  Optional: 'var(--violet)',
  Recurring: 'var(--teal)',
  Essentials: 'var(--gold)',
};

function base(w: number, h: number, label: string) {
  return d3.create('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('width', w).attr('height', h)
    .attr('role', 'img').attr('aria-label', label);
}

export interface ScrubOptions {
  /** x position (in svg units) of each scrubbable point. */
  xs: number[];
  top: number;
  bottom: number;
  /** Index the keyboard starts from. */
  start: number;
  /** Called with the active index, or null when scrubbing ends. */
  show: (i: number | null) => void;
}

/**
 * Shared scrubbing for line and bar charts: pointer (mouse and touch) and ← → / Home / End keys move a
 * vertical rule; `show` renders the readout. Vertical swipes still scroll the page (touch-action: pan-y).
 */
export function addScrub(svg: d3.Selection<SVGSVGElement, undefined, null, undefined>, o: ScrubOptions): void {
  const node = svg.node()!;
  const rule = svg.append('line').attr('class', 'scrub-rule').attr('y1', o.top).attr('y2', o.bottom).style('display', 'none');
  let current = o.start;
  const set = (i: number | null) => {
    if (i === null) { rule.style('display', 'none'); o.show(null); return; }
    current = Math.max(0, Math.min(o.xs.length - 1, i));
    rule.attr('x1', o.xs[current]).attr('x2', o.xs[current]).style('display', null);
    o.show(current);
  };
  const nearest = (e: PointerEvent) => {
    const r = node.getBoundingClientRect();
    const vx = (e.clientX - r.left) * (node.viewBox.baseVal.width / r.width);
    return d3.minIndex(o.xs, (x) => Math.abs(x - vx));
  };
  svg.attr('class', 'scrub').attr('tabindex', 0)
    .on('pointerdown pointermove', (e: PointerEvent) => set(nearest(e)))
    .on('pointerleave', (e: PointerEvent) => { if (e.pointerType === 'mouse' && document.activeElement !== node) set(null); })
    .on('focus', () => set(current))
    .on('blur', () => set(null))
    .on('keydown', (e: KeyboardEvent) => {
      const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: o.xs.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      set(next);
    });
}

const shortMonth = d3.utcFormat('%b');
const longMonth = d3.utcFormat('%B');
const monthDate = (month: string) => new Date(month + '-01T00:00:00Z');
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
  const prevShort = shortMonth(monthDate(prev));
  const readout = h('p', { class: 'readout num', 'aria-live': 'polite' });
  const show = (day: number) => {
    const v = day <= endDay ? valueOn(now, day) : null;
    const t = valueOn(typ, day), l = valueOn(last, day);
    readout.replaceChildren(h('b', {}, dayLabel(isoDay(month, day))),
      v !== null ? ` · ${ils(v)}` : '',
      t !== null ? ` · usual ${ils(t)}` : '',
      l !== null ? ` · ${prevShort} ${ils(l)}` : '');
  };
  const days = d3.range(1, dim + 1);
  const fallback = Math.max(1, endDay);
  show(fallback);
  addScrub(svg, { xs: days.map((d) => x(d)), top: m.t - 6, bottom: H - m.b, start: fallback - 1, show: (i) => show(i === null ? fallback : days[i]) });

  return h('div', {}, readout, svg.node()!);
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
}

/** "Month over month": stacked group bars, each labelled with its total; tap, click or Enter selects a month. */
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
  const svg = base(w, H, label);
  svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--line)');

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
    labels.append('text').attr('class', `anno halo${sel ? '' : ' muted'}`).attr('text-anchor', 'middle')
      .attr('x', x0 + bw / 2).attr('y', y(Math.max(0, r.total)) - 6).text(fmt(r.total));
    axis.append('text').attr('class', sel ? 'mb-sel' : null).attr('text-anchor', 'middle').attr('x', x0 + bw / 2).attr('y', H - m.b + 16)
      .text(shortMonth(monthDate(r.month)));
    if (!r.complete) axis.append('text').attr('text-anchor', 'middle').attr('x', x0 + bw / 2).attr('y', H - m.b + 30).text('so far');
  }

  if (o.usual !== null) {
    svg.append('line').attr('class', 'mb-usual').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(o.usual)).attr('y2', y(o.usual));
    svg.append('text').attr('class', 'anno muted').attr('x', w - m.r + 6).attr('y', y(o.usual) + 4).text('usual');
  }

  const readout = h('p', { class: 'readout num', 'aria-live': 'polite' });
  const show = (r: MonthTotalRow) => readout.replaceChildren(h('b', {}, shortMY(r.month)), ` · ${ils(r.total)}${r.complete ? '' : ' so far'}`,
    ...STACK.slice().reverse().map((g) => ` · ${g.toLowerCase()} ${ils(r.byGroup[g])}`));
  const start = Math.max(0, rows.findIndex((r) => r.month === o.selected));
  let at = start;
  show(rows[start]);
  addScrub(svg, {
    xs: rows.map((r) => x(r.month)! + bw / 2), top: m.t - 8, bottom: H - m.b, start,
    show: (i) => { if (i !== null) at = i; show(rows[i ?? start]); },
  });
  svg.classed('mb', true)
    .on('click', () => o.onPick(rows[at].month))
    .on('keydown.pick', (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onPick(rows[at].month); } });
  return h('div', {}, readout, svg.node()!);
}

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
  svg.append('g').attr('class', 'axis').selectAll('text').data(ahead.filter((_, i) => i % 3 === 0)).join('text')
    .attr('x', (a) => x(a.month)! + x.bandwidth() / 2).attr('y', H - 4).attr('text-anchor', 'middle')
    .text((a) => (a.month.endsWith('-01') ? monthYear(monthDate(a.month)) : shortMonth(monthDate(a.month))));
  return svg.node()!;
}
