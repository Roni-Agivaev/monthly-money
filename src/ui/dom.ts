type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => unknown)>;

/** Tiny element builder. Strings become text nodes, so untrusted text is always safe. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of kids) {
    if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'number' ? String(c) : c);
  }
  return el;
}

let pendingFocus = '';

/** Focus the element with `id` as soon as a chart draws it (charts draw after layout, not during a render). */
export function focusWhenDrawn(id: string): void {
  pendingFocus = id;
}

/** A box that (re)draws its chart whenever its width changes. */
export function chartSlot(cls: string, draw: (width: number) => Element): HTMLDivElement {
  const div = h('div', { class: cls });
  let last = 0;
  const ro = new ResizeObserver(([entry]) => {
    if (!div.isConnected) { ro.disconnect(); return; }
    const w = Math.round(entry.contentRect.width);
    if (w > 0 && Math.abs(w - last) > 4) {
      last = w;
      div.replaceChildren(draw(w));
      const el = pendingFocus ? div.querySelector<HTMLElement | SVGElement>(`#${CSS.escape(pendingFocus)}`) : null;
      if (el) { pendingFocus = ''; el.focus(); }
    }
  });
  ro.observe(div);
  return div;
}

export function showDialog(dlg: HTMLDialogElement): void {
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

/** Names wrapped in <bdi> so Hebrew sits correctly inside English text. */
export function bdiList(names: string[], sep = ' and '): Node[] {
  const out: Node[] = [];
  names.forEach((n, i) => {
    if (i) out.push(document.createTextNode(sep));
    out.push(h('bdi', {}, n));
  });
  return out;
}
