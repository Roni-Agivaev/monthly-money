import * as d3 from 'd3';

export interface ScrubOptions {
  /** x position (in svg units) of each scrubbable point. */
  xs: number[];
  top: number;
  bottom: number;
  /** Index the keyboard starts from. */
  start: number;
  /**
   * Called with the active index, or null when scrubbing ends. `announce` is true only for keyboard moves and
   * at pointerup, so a live region is not flooded while a finger or mouse drags across the chart.
   */
  show: (i: number | null, announce: boolean) => void;
}

/**
 * Shared scrubbing for line and bar charts: pointer (mouse and touch) and ← → / Home / End keys move a
 * vertical rule; `show` renders the readout. Vertical swipes still scroll the page (touch-action: pan-y).
 */
export function addScrub(svg: d3.Selection<SVGSVGElement, undefined, null, undefined>, o: ScrubOptions): void {
  const node = svg.node()!;
  const rule = svg.append('line').attr('class', 'scrub-rule').attr('y1', o.top).attr('y2', o.bottom).style('display', 'none');
  let current = o.start;
  const set = (i: number | null, announce = false) => {
    if (i === null) { rule.style('display', 'none'); o.show(null, false); return; }
    current = Math.max(0, Math.min(o.xs.length - 1, i));
    rule.attr('x1', o.xs[current]).attr('x2', o.xs[current]).style('display', null);
    o.show(current, announce);
  };
  const nearest = (e: PointerEvent) => {
    const r = node.getBoundingClientRect();
    const vx = (e.clientX - r.left) * (node.viewBox.baseVal.width / r.width);
    return d3.minIndex(o.xs, (x) => Math.abs(x - vx));
  };
  svg.classed('scrub', true).attr('tabindex', 0)
    .on('pointerdown pointermove', (e: PointerEvent) => set(nearest(e)))
    .on('pointerup', (e: PointerEvent) => set(nearest(e), true))
    .on('pointerleave', (e: PointerEvent) => { if (e.pointerType === 'mouse' && document.activeElement !== node) set(null); })
    .on('focus', () => set(current))
    .on('blur', () => set(null))
    .on('keydown', (e: KeyboardEvent) => {
      const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: o.xs.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      set(next, true);
    });
}
