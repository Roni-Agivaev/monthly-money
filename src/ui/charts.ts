import * as d3 from 'd3';
import type { DayRow, SplitRow } from '../insights/breakdowns';
import { dayLabel, ils } from '../lib/format';
import type { Group } from '../types';

export const GROUP_COLOR: Record<Group, string> = {
  Optional: 'var(--violet)',
  Recurring: 'var(--teal)',
  Essentials: 'var(--gold)',
};

const parse = (d: string) => new Date(d + 'T00:00:00Z');

function base(w: number, h: number, label: string) {
  return d3.create('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('width', w).attr('height', h)
    .attr('role', 'img').attr('aria-label', label);
}

export function pulseChart(days: DayRow[], w: number): SVGSVGElement {
  const h = 150, m = { t: 12, r: 10, b: 24, l: 10 };
  const svg = base(w, h, 'Running total through the month');
  if (!days.length) return svg.node()!;
  const x = d3.scaleUtc().domain([parse(days[0].date), parse(days[days.length - 1].date)]).range([m.l, w - m.r]);
  const y = d3.scaleLinear()
    .domain([Math.min(0, d3.min(days, (d) => d.cumulative) ?? 0), Math.max(1, d3.max(days, (d) => d.cumulative) ?? 1)])
    .nice().range([h - m.b, m.t]);

  const grad = svg.append('defs').append('linearGradient').attr('id', 'pulse-fill').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
  grad.append('stop').attr('offset', 0).attr('stop-color', '#6a4cf5').attr('stop-opacity', 0.28);
  grad.append('stop').attr('offset', 1).attr('stop-color', '#6a4cf5').attr('stop-opacity', 0);

  const area = d3.area<DayRow>().x((d) => x(parse(d.date))).y0(y(0)).y1((d) => y(d.cumulative)).curve(d3.curveMonotoneX);
  const line = d3.line<DayRow>().x((d) => x(parse(d.date))).y((d) => y(d.cumulative)).curve(d3.curveMonotoneX);
  svg.append('path').attr('d', area(days) ?? '').attr('fill', 'url(#pulse-fill)');
  svg.append('path').attr('d', line(days) ?? '').attr('fill', 'none').style('stroke', 'var(--violet)').attr('stroke-width', 2.5);

  svg.append('g').selectAll('circle').data(days).join('circle')
    .attr('cx', (d) => x(parse(d.date))).attr('cy', (d) => y(d.cumulative)).attr('r', 7).attr('fill', 'transparent')
    .append('title').text((d) => `${dayLabel(d.date)}: ${ils(d.cumulative)} so far`);

  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat((d) => dayLabel((d as Date).toISOString().slice(0, 10))).tickSize(0).tickPadding(8))
    .call((g) => g.select('.domain').remove());
  return svg.node()!;
}

export function dailyChart(days: DayRow[], w: number): SVGSVGElement {
  const h = 200, m = { t: 22, r: 6, b: 24, l: 6 };
  const svg = base(w, h, 'Spending per day');
  const x = d3.scaleBand<string>().domain(days.map((d) => d.date)).range([m.l, w - m.r]).padding(0.25);
  const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(days, (d) => d.total) ?? 1)]).nice().range([h - m.b, m.t]);
  const top = new Set([...days].filter((d) => d.total > 0).sort((a, b) => b.total - a.total).slice(0, 3).map((d) => d.date));
  const val = (d: DayRow) => Math.max(0, d.total);

  svg.append('g').selectAll('rect').data(days).join('rect')
    .attr('x', (d) => x(d.date)!).attr('width', x.bandwidth())
    .attr('y', (d) => y(val(d))).attr('height', (d) => y(0) - y(val(d))).attr('rx', 2)
    .style('fill', (d) => (top.has(d.date) ? 'var(--violet)' : 'color-mix(in srgb, var(--violet) 35%, transparent)'))
    .append('title').text((d) => `${dayLabel(d.date)}: ${ils(d.total)}${d.biggest ? ` — biggest: ${d.biggest.merchant} ${ils(d.biggest.amount)}` : ''}`);

  svg.append('g').selectAll('text').data(days.filter((d) => top.has(d.date))).join('text')
    .attr('class', 'anno').attr('text-anchor', 'middle')
    .attr('x', (d) => x(d.date)! + x.bandwidth() / 2).attr('y', (d) => y(d.total) - 6).text((d) => ils(d.total));

  const ticks = days.filter((_, i) => i === 0 || (i + 1) % 7 === 0).map((d) => d.date);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat((d) => dayLabel(d)).tickSize(0).tickPadding(8))
    .call((g) => g.select('.domain').remove());
  return svg.node()!;
}

export function ringChart(parts: SplitRow[], size: number): SVGSVGElement {
  const r = size / 2;
  const svg = base(size, size, 'Optional, recurring and essential spending');
  const g = svg.append('g').attr('transform', `translate(${r},${r})`);
  const pie = d3.pie<SplitRow>().value((p) => Math.max(0, p.total)).sort(null).padAngle(0.03);
  const arc = d3.arc<d3.PieArcDatum<SplitRow>>().innerRadius(r * 0.68).outerRadius(r - 2).cornerRadius(4);
  g.selectAll('path').data(pie(parts)).join('path')
    .attr('d', (d) => arc(d) ?? '').style('fill', (d) => GROUP_COLOR[d.data.group])
    .append('title').text((d) => `${d.data.group}: ${ils(d.data.total)}`);
  g.append('text').attr('class', 'ring-total').attr('text-anchor', 'middle').attr('dy', '0.35em')
    .text(ils(d3.sum(parts, (p) => Math.max(0, p.total))));
  return svg.node()!;
}
