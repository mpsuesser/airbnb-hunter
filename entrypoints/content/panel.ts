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
}

const INITIAL_VISIBLE = 12;

/*
 * Airbnb pages are light-only. Measured pairs (WCAG 2): --muted on --bg 4.94,
 * --accent-solid text on --bg 4.70, white on --accent-solid 5.16, --danger on --bg 5.35.
 * Font sizes stay in px: rem here would follow Airbnb's root size, not the reader's.
 */
const CSS = `
  :host {
    all: initial; display: block; margin: 0 0 32px;
    --bg: #fdf3e3; --fg: #0b2447; --muted: #5b6b82; --line: #efdfc4; --hover: #f6e7cd;
    --accent-solid: #d90b3e; --danger: #b8360c;
  }
  * { box-sizing: border-box; }
  .panel {
    padding: 18px 20px 20px; border-radius: 16px; border: 1px solid var(--line);
    background: var(--bg); color: var(--fg);
    font: 400 14px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
    -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
  }
  header { display: flex; align-items: center; gap: 4px 12px; flex-wrap: wrap; }
  .title { display: flex; align-items: baseline; gap: 4px 12px; flex-wrap: wrap; }
  h2 { margin: 0; font-size: 18px; font-weight: 700; line-height: 1.2; }
  .meta, .progress { font-size: 13px; font-variant-numeric: tabular-nums; }
  .meta { color: var(--muted); }
  .progress { color: var(--accent-solid); font-weight: 600; }
  .actions { margin-inline-start: auto; display: flex; gap: 8px; }
  button {
    all: initial; cursor: pointer; padding: 5px 12px; border-radius: 999px;
    border: 1px solid var(--line); color: var(--fg);
    font: 600 12px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
    transition: background-color 150ms ease-out, scale 150ms ease-out;
  }
  button:active { scale: 0.96; }
  button:focus-visible, a.info:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  a.info:focus-visible { border-radius: 8px; }
  .note { margin: 12px 0 0; color: var(--muted); font-size: 13px; text-wrap: pretty; }
  .note.error { color: var(--danger); }
  .grid {
    display: grid; gap: 20px 16px; margin-top: 16px;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  }
  .card { color: inherit; }
  a.info { display: block; color: inherit; text-decoration: none; }
  .name {
    margin-top: 8px; font-weight: 600; line-height: 1.3;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .line { color: var(--muted); font-size: 13px; }
  .price { margin-top: 2px; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
  .chip {
    padding: 1px 8px; border-radius: 999px; background: var(--accent-solid); color: #fff;
    font-size: 12px; font-weight: 600; white-space: nowrap;
  }
  .collapsed .body { display: none; }
  ${CAROUSEL_CSS}
  @media (hover: hover) {
    button:hover { background: var(--hover); }
    a.info:hover .name { text-decoration: underline; text-underline-offset: 2px; }
  }
`;

const plural = new Intl.PluralRules('en');
/** "1 home", "270 homes". */
export const count = (n: number, one: string, other: string) =>
  `${n.toLocaleString('en')} ${plural.select(n) === 'one' ? one : other}`;
const anyOf = new Intl.ListFormat('en', { type: 'disjunction' });

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function card(pick: Pick): string {
  const { listing } = pick;
  const href = `/rooms/${listing.id}?${new URLSearchParams(listing.linkParams)}`;
  return `
    <div class="card" data-id="${esc(listing.id)}">
      ${photoStrip(listing, href, `Page ${pick.page}`)}
      <a class="info" href="${esc(href)}" target="_blank" rel="noopener">
        <div class="name">${esc(listing.name || listing.title)}</div>
        <div class="line">${esc(listing.title)}${listing.rating ? ` · ★ ${esc(listing.rating)}` : ''}</div>
        <div class="line">${esc(listing.roomLines.join(' · '))}</div>
        ${listing.price ? `<div class="price">${esc(listing.price)}</div>` : ''}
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
    const focused = (shadow.activeElement as HTMLElement | null)?.dataset.action;
    set(
      head,
      `
      <header>
        <div class="title">
          <h2 id="hunter-picks-title">Hunter for Airbnb picks${state.picks.length ? ` · ${state.picks.length}` : ''}</h2>
          <span class="meta">${esc(state.scope)}</span>
          ${state.progress ? `<span class="progress">${esc(state.progress)}</span>` : ''}
        </div>
        <div class="actions">
          ${more > 0 && !collapsed ? `<button type="button" data-action="all">${showAll ? 'Show fewer' : `Show all ${state.picks.length}`}</button>` : ''}
          <button type="button" data-action="rescan">Rescan</button>
          <button type="button" data-action="collapse" aria-expanded="${!collapsed}" aria-controls="hunter-picks-body">${collapsed ? 'Expand' : 'Collapse'}</button>
        </div>
      </header>
      ${state.error ? `<p class="note error">Couldn’t scan this search (${esc(state.error)}). Rescan to try again.</p>` : ''}`,
    );
    // Re-rendering replaced the button the user just pressed; keep their place.
    if (focused) shadow.querySelector<HTMLElement>(`[data-action="${focused}"]`)?.focus();
    set(
      body,
      visible.length
        ? `<div class="grid">${visible.map(card).join('')}</div>`
        : `<p class="note">${
            state.progress
              ? 'Scanning results…'
              : `No listings in this search mention ${esc(anyOf.format(state.keywords.map((k) => `“${k}”`)))}.`
          }</p>`,
    );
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
