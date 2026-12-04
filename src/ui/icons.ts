/** Authored inline icons: 24px grid, stroke 2, round caps, currentColor, hidden from assistive tech. */

const NS = 'http://www.w3.org/2000/svg';

function icon(name: string, ...shapes: [tag: 'path' | 'circle', attrs: Record<string, string | number>][]): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: `icon icon-${name}`,
  })) svg.setAttribute(k, String(v));
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}

const p = (d: string): ['path', { d: string }] => ['path', { d }];

export const chevronLeft = () => icon('chevron-left', p('M15 6l-6 6 6 6'));
export const chevronRight = () => icon('chevron-right', p('M9 6l6 6-6 6'));
export const plus = () => icon('plus', p('M12 5v14M5 12h14'));
export const arrowUp = () => icon('arrow-up', p('M12 19V5M6 11l6-6 6 6'));
export const arrowDown = () => icon('arrow-down', p('M12 5v14M6 13l6 6 6-6'));
export const close = () => icon('close', p('M6 6l12 12M18 6L6 18'));
export const info = () => icon('info', ['circle', { cx: 12, cy: 12, r: 9 }], p('M12 11v5M12 8h.01'));
export const calendar = () => icon('calendar', p('M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4'));
export const gear = () => icon('gear',
  ['circle', { cx: 12, cy: 12, r: 3 }],
  p('M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'));
export const flame = () => icon('flame', p('M12 21c-3.9 0-7-2.8-7-6.6 0-2.6 1.5-4.4 3-5.9.3 1.6 1.2 2.7 2.4 3.2C10 8 11.5 5 14.5 3c-.3 2.8.8 4.6 2.2 6.2C18 10.7 19 12.3 19 14.4 19 18.2 15.9 21 12 21z'));
export const trophy = () => icon('trophy', p('M8 4h8v6a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 14v3M8.5 20h7M10 17h4v3h-4z'));
export const sparkle = () => icon('sparkle', p('M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6L12 3zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z'));
