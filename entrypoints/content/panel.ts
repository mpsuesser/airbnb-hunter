import type { Pick } from '@/utils/ranking';
import { CAROUSEL_CSS, photoStrip, wireCarousel } from './carousel';

export interface PanelState {
  picks: Pick[];
  /** e.g. "Reading descriptions 40/120…"; empty when finished. */
  progress: string;
  /** e.g. "270 homes on 15 pages". */
  scope: string;
  error: string | null;
  /** The include keywords, for the empty state. */
  keywords: string[];
  /** How many of this page's own listings are hidden; null when nothing is filtered. */
  status: { hidden: number; total: number; matched: number; revealed: boolean } | null;
}

const INITIAL_VISIBLE = 12;

/** The extension's icon (branding/logo.svg), inline so the page needs no web-accessible resource. */
export const LOGO = `<svg class="logo" viewBox="0 0 1024 1024" aria-hidden="true"><g fill="#FF385C" stroke="#FF385C"><circle cx="512" cy="512" r="406" fill="none" stroke-width="64"/><g stroke="none"><rect x="486" y="20" width="52" height="233"/><rect x="486" y="771" width="52" height="233"/><rect x="20" y="486" width="233" height="52"/><rect x="771" y="486" width="233" height="52"/></g><g transform="translate(512 507) scale(0.82) translate(-512 -507)"><rect x="599" y="345" width="68" height="160" stroke="none"/><path d="M512 318 L300 524 L724 524 Z" stroke-width="24" stroke-linejoin="round"/><rect x="352" y="510" width="320" height="187" rx="12" stroke="none"/></g></g></svg>`;

/*
 * Airbnb pages are light-only. Measured pairs (WCAG 2): --muted on --bg 4.94,
 * --accent-solid text on --bg 4.70, white on --accent-solid 5.16, --danger on --bg 5.35.
 * Font sizes stay in px: rem here would follow Airbnb's root size, not the reader's.
 */
const CSS = `
  :host {
    all: initial; display: block; margin: 0 0 32px;
    --bg: #fff; --rule: #e4cfa6; --fg: #0b2447; --muted: #5b6b82; --line: #efdfc4; --hover: #f6e7cd;
    --accent-solid: #d90b3e; --danger: #b8360c;
  }
  * { box-sizing: border-box; }
  .panel {
    padding: 28px 0; border-block: 1px solid var(--rule);
    color: var(--fg);
    font: 400 14px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
    -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
  }
  header { display: flex; align-items: center; gap: 12px 16px; flex-wrap: wrap; }
  .logo { flex: none; width: 36px; height: 36px; }
  .title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  h2 { margin: 0; font-size: 20px; font-weight: 700; line-height: 1.2; }
  .meta, .progress { font-size: 13px; font-variant-numeric: tabular-nums; }
  .meta { color: var(--muted); }
  .progress { color: var(--accent-solid); font-weight: 600; }
  .actions { margin-inline-start: auto; display: flex; gap: 8px; }
  button {
    all: initial; cursor: pointer; padding: 7px 14px; border-radius: 999px;
    border: 1px solid var(--line); color: var(--fg);
    font: 600 13px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
    transition: background-color 150ms ease-out, scale 150ms ease-out;
  }
  button:active { scale: 0.96; }
  button:focus-visible, a.info:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  a.info:focus-visible { border-radius: 8px; }
  .status {
    display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; margin-top: 16px;
    color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums;
  }
  .note { margin: 12px 0 0; color: var(--muted); font-size: 13px; text-wrap: pretty; }
  .note.error { color: var(--danger); }
  .grid {
    display: grid; gap: 32px 20px; margin-top: 24px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  @media (max-width: 560px) { .grid { grid-template-columns: minmax(0, 1fr); } }
  .foot { display: flex; justify-content: center; margin-top: 28px; }
  .card { color: inherit; }
  a.info { display: block; color: inherit; text-decoration: none; }
  .row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: 12px; }
  .name { font-weight: 600; line-height: 1.3; min-width: 0; }
  .rating { flex: none; font-size: 13px; font-weight: 500; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .line { margin-top: 2px; color: var(--muted); font-size: 14px; line-height: 1.35; }
  .price { margin-top: 8px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .price s { color: var(--muted); font-weight: 400; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
  .chip {
    padding: 1px 8px; border-radius: 999px; background: var(--accent-solid); color: #fff;
    font-size: 12px; font-weight: 600; white-space: nowrap;
  }
  .collapsed .body { display: none; }
  ${CAROUSEL_CSS}
  @media (hover: hover) {
    button:hover { background: var(--hover); }
  }
`;

const plural = new Intl.PluralRules('en');
/** "1 home", "270 homes". */
export const count = (n: number, one: string, other: string) =>
  `${n.toLocaleString('en')} ${plural.select(n) === 'one' ? one : other}`;
const anyOf = new Intl.ListFormat('en', { type: 'disjunction' });

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function priceHtml({ priceParts: p, price }: Pick['listing']): string {
  if (!p.current) return price ? `<div class="price">${esc(price)}</div>` : '';
  return `<div class="price">${p.original ? `<s>${esc(p.original)}</s> ` : ''}${esc(p.current)}${p.qualifier ? ` <span class="qualifier" style="font-weight:400">${esc(p.qualifier)}</span>` : ''}</div>`;
}

function statusRow({ hidden, total, matched, revealed }: NonNullable<PanelState['status']>): string {
  const matches = matched ? ` · ${count(matched, 'match', 'matches')} on top` : '';
  return `<div class="status" role="status"><span>${revealed ? 'Dimming' : 'Hiding'} ${hidden} of ${count(total, 'listing', 'listings')} below${matches}</span>${
    hidden ? `<button type="button" data-action="reveal">${revealed ? 'Hide them' : 'Show them'}</button>` : ''
  }</div>`;
}

function card(pick: Pick): string {
  const { listing } = pick;
  const href = `/rooms/${listing.id}?${new URLSearchParams(listing.linkParams)}`;
  return `
    <div class="card" data-id="${esc(listing.id)}">
      ${photoStrip(listing, href, `Page ${pick.page}`)}
      <a class="info" href="${esc(href)}" target="_blank" rel="noopener">
        <div class="row"><span class="name">${esc(listing.title)}</span>${listing.rating ? `<span class="rating">★ ${esc(listing.rating)}</span>` : ''}</div>
        ${listing.subtitle ? `<div class="line">${esc(listing.subtitle)}</div>` : ''}
        ${listing.roomLines.length ? `<div class="line">${esc(listing.roomLines.join(' · '))}</div>` : ''}
        ${priceHtml(listing)}
        <div class="chips">${pick.matched.map((k) => `<span class="chip">${esc(k)}</span>`).join('')}</div>
      </a>
    </div>`;
}

/** "Hunter for Airbnb picks": matches from every results page, in a shadow root inserted above the results. */
export function createPanel(
  onRescan: () => void,
  hooks: {
    /** The picks currently listed, for the map. */
    onShown: (picks: Pick[]) => void;
    /** The listing whose card is hovered or focused; null when none. */
    onActive: (id: string | null) => void;
    /** Hide or dim the listings the filters reject. */
    onToggleHidden: () => void;
  },
) {
  const host = document.createElement('airbnb-hunter-picks');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;
  const root = document.createElement('section');
  root.className = 'panel';
  root.setAttribute('aria-labelledby', 'hunter-picks-title');
  shadow.append(style, root);

  const carousel = wireCarousel(shadow);
  let collapsed = false;
  let showAll = false;
  let last: PanelState | null = null;
  const cardId = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id;
  const leaving = (e: MouseEvent | FocusEvent) =>
    !(e.relatedTarget instanceof Node && (e.target as HTMLElement).closest('.card')?.contains(e.relatedTarget));
  root.addEventListener('mouseover', (e) => {
    const id = cardId(e);
    if (id) hooks.onActive(id);
  });
  root.addEventListener('mouseout', (e) => {
    if (cardId(e) && leaving(e)) hooks.onActive(null);
  });
  root.addEventListener('focusin', (e) => {
    const id = cardId(e);
    if (id) hooks.onActive(id);
  });
  root.addEventListener('focusout', (e) => {
    if (cardId(e) && leaving(e)) hooks.onActive(null);
  });

  root.addEventListener('click', (e) => {
    const action = (e.target as HTMLElement).closest('button')?.dataset.action;
    if (action === 'prev' || action === 'next') return; // the carousel handles these
    if (action === 'reveal') return hooks.onToggleHidden();
    if (action === 'rescan') onRescan();
    if (action === 'collapse') collapsed = !collapsed;
    if (action === 'all') showAll = !showAll;
    if (action && last) render(last);
  });

  const head = document.createElement('div');
  const body = document.createElement('div');
  body.className = 'body';
  body.id = 'hunter-picks-body';
  root.append(head, body);

  /** Only touch the DOM when the markup changed, so images don't reload while scanning. */
  function set(el: HTMLElement, html: string) {
    if (el.dataset.html !== html) {
      el.innerHTML = html;
      el.dataset.html = html;
    }
  }

  function render(state: PanelState) {
    last = state;
    root.classList.toggle('collapsed', collapsed);
    const visible = showAll ? state.picks : state.picks.slice(0, INITIAL_VISIBLE);
    const more = state.picks.length - INITIAL_VISIBLE;
    const toggle = `<button type="button" data-action="all">${showAll ? 'Show fewer' : `Show all ${state.picks.length}`}</button>`;
    const active = shadow.activeElement as HTMLElement | null;
    const focused = active?.dataset.action;
    const inFoot = !!active?.closest('.foot');
    set(
      head,
      `
      <header>
        ${LOGO}
        <div class="title">
          <h2 id="hunter-picks-title">Hunter for Airbnb picks${state.picks.length ? ` · ${state.picks.length}` : ''}</h2>
          <span class="meta">${esc(state.scope)}</span>
          ${state.progress ? `<span class="progress">${esc(state.progress)}</span>` : ''}
        </div>
        <div class="actions">
          ${more > 0 && !collapsed ? toggle : ''}
          <button type="button" data-action="rescan">Rescan</button>
          <button type="button" data-action="collapse" aria-expanded="${!collapsed}" aria-controls="hunter-picks-body">${collapsed ? 'Expand' : 'Collapse'}</button>
        </div>
      </header>
      ${state.status ? statusRow(state.status) : ''}
      ${state.error ? `<p class="note error">Couldn’t scan this search (${esc(state.error)}). Rescan to try again.</p>` : ''}`,
    );
    // Re-rendering replaced the button the user just pressed; keep their place.
    set(
      body,
      visible.length
        ? `<div class="grid">${visible.map(card).join('')}</div>${more > 0 && !collapsed ? `<div class="foot">${toggle}</div>` : ''}`
        : `<p class="note">${
            state.progress
              ? 'Scanning results…'
              : `No listings in this search mention ${esc(anyOf.format(state.keywords.map((k) => `“${k}”`)))}.`
          }</p>`,
    );
    if (focused) {
      const scope = inFoot ? '.foot ' : 'header ';
      (shadow.querySelector<HTMLElement>(`${scope}[data-action="${focused}"]`) ??
        shadow.querySelector<HTMLElement>(`[data-action="${focused}"]`))?.focus({ preventScroll: true });
    }
    carousel.restore();
    hooks.onShown(visible);
  }

  return {
    host,
    render,
    /** Keep the panel directly above `anchor` (re-inserting if the page re-rendered it away). */
    place(anchor: Element) {
      if (host.nextElementSibling !== anchor || !host.isConnected) anchor.before(host);
    },
    remove() {
      host.remove();
      hooks.onShown([]);
    },
  };
}
