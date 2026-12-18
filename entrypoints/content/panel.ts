import type { Pick } from '@/utils/ranking';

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
  button:focus-visible, a.info:focus-visible, .track:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  a.info:focus-visible { border-radius: 8px; }
  .nav:focus-visible { outline-color: var(--fg); outline-offset: 1px; }
  .note { margin: 12px 0 0; color: var(--muted); font-size: 13px; text-wrap: pretty; }
  .note.error { color: var(--danger); }
  .grid {
    display: grid; gap: 20px 16px; margin-top: 16px;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  }
  .card { color: inherit; }
  a.info, a.slide { display: block; color: inherit; text-decoration: none; }
  .track {
    display: flex; width: 100%; height: 100%; overflow-x: auto; scroll-snap-type: x mandatory;
    scrollbar-width: none; overscroll-behavior-x: contain;
  }
  .track::-webkit-scrollbar { display: none; }
  a.slide { flex: 0 0 100%; height: 100%; scroll-snap-align: start; scroll-snap-stop: always; }
  .nav {
    position: absolute; top: 50%; z-index: 2; translate: 0 -50%;
    display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border-radius: 50%;
    border: 0; background: rgb(255 255 255 / 0.92); color: var(--fg);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.08), 0 2px 4px rgb(0 0 0 / 0.18);
    opacity: 0; pointer-events: none;
    transition: opacity 150ms ease-out, scale 150ms ease-out;
  }
  .nav svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
  .nav.prev { inset-inline-start: 8px; }
  .nav.next { inset-inline-end: 8px; }
  .photo:focus-within .nav { opacity: 1; pointer-events: auto; }
  /* At either end the arrow vanishes but keeps its hitbox, so a click meant to advance
     doesn't fall through to the listing link and open a new tab. */
  .nav[aria-disabled='true'] { opacity: 0 !important; pointer-events: auto; cursor: default; }
  .dots {
    position: absolute; bottom: 8px; inset-inline: 0; z-index: 1; pointer-events: none;
    display: flex; justify-content: center; gap: 4px;
  }
  .dot { width: 6px; height: 6px; border-radius: 50%; background: rgb(255 255 255 / 0.6); box-shadow: 0 0 2px rgb(0 0 0 / 0.35); }
  .dot.on { background: #fff; }
  .photo {
    position: relative; aspect-ratio: 4 / 3; border-radius: 12px; overflow: hidden;
    background: var(--line);
  }
  .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
  /* Image edge: pure black at 10%, never a tinted neutral. */
  .photo::after {
    content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.1);
  }
  .page {
    position: absolute; top: 8px; inset-inline-start: 8px; z-index: 1;
    padding: 2px 8px; border-radius: 999px;
    background: rgb(11 36 71 / 0.85); color: #fff;
    font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums;
  }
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
  @media (prefers-reduced-motion: reduce) { .nav { transition: none; } }
  @media (hover: hover) {
    button:hover { background: var(--hover); }
    .nav:hover { background: #fff; scale: 1.06; }
    .photo:hover .nav { opacity: 1; pointer-events: auto; }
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

function photoUrl(url: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set('im_w', '480');
    return u.href;
  } catch {
    return url;
  }
}

const chevron = (d: string) => `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="${d}" /></svg>`;

function photos({ listing, page }: Pick, href: string): string {
  const label = esc(listing.name || listing.title);
  const many = listing.photos.length > 1;
  return `
      <div class="photo">
        <div class="track"${many ? ` role="group" aria-roledescription="carousel" aria-label="Photos of ${label}"` : ''}>
          ${listing.photos
            .map(
              (url, i) =>
                `<a class="slide" href="${esc(href)}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"><img src="${esc(photoUrl(url))}" alt="" ${i === 0 ? '' : 'loading="lazy" '}draggable="false" /></a>`,
            )
            .join('')}
        </div>
        <span class="page">Page ${page}</span>
        ${
          many
            ? `<button type="button" class="nav prev" data-action="prev" aria-label="Previous photo" aria-disabled="true" tabindex="-1">${chevron('M7.5 2 3.5 6l4 4')}</button>
        <button type="button" class="nav next" data-action="next" aria-label="Next photo">${chevron('M4.5 2l4 4-4 4')}</button>
        <div class="dots" aria-hidden="true">${listing.photos.map((_, i) => `<span class="dot${i === 0 ? ' on' : ''}"></span>`).join('')}</div>`
            : ''
        }
      </div>`;
}

function card(pick: Pick): string {
  const { listing } = pick;
  const href = `/rooms/${listing.id}?${new URLSearchParams(listing.linkParams)}`;
  return `
    <div class="card" data-id="${esc(listing.id)}">
      ${photos(pick, href)}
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
export function createPanel(onRescan: () => void) {
  const host = document.createElement('airbnb-hunter-picks');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;
  const root = document.createElement('section');
  root.className = 'panel';
  root.setAttribute('aria-labelledby', 'hunter-picks-title');
  shadow.append(style, root);

  let collapsed = false;
  let showAll = false;
  let last: PanelState | null = null;
  /** Photo each card is showing, by listing id, so scanning (which re-renders) doesn't reset them. */
  const shown = new Map<string, number>();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function setEnabled(nav: HTMLElement, enabled: boolean) {
    if (enabled) {
      nav.removeAttribute('aria-disabled');
      nav.removeAttribute('tabindex');
    } else {
      nav.setAttribute('aria-disabled', 'true');
      nav.tabIndex = -1;
    }
  }

  /** Bring a card's dots and arrows in line with where its photo strip is scrolled. */
  function syncPhotos(card: HTMLElement) {
    const track = card.querySelector<HTMLElement>('.track');
    if (!track || !track.clientWidth) return;
    const dots = card.querySelectorAll('.dot');
    const index = Math.max(0, Math.min(dots.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
    shown.set(card.dataset.id!, index);
    dots.forEach((dot, i) => dot.classList.toggle('on', i === index));
    setEnabled(card.querySelector<HTMLElement>('.prev')!, index > 0);
    setEnabled(card.querySelector<HTMLElement>('.next')!, index < dots.length - 1);
  }

  function restorePhotos() {
    for (const card of shadow.querySelectorAll<HTMLElement>('.card')) {
      const track = card.querySelector<HTMLElement>('.track');
      const index = shown.get(card.dataset.id!) ?? 0;
      if (track?.clientWidth && Math.round(track.scrollLeft / track.clientWidth) !== index) {
        track.scrollTo({ left: index * track.clientWidth, behavior: 'instant' });
      }
      syncPhotos(card);
    }
  }

  // `scroll` doesn't bubble, so listen in the capture phase.
  shadow.addEventListener(
    'scroll',
    (e) => {
      const card = (e.target as HTMLElement).closest?.<HTMLElement>('.card');
      if (card) syncPhotos(card);
    },
    true,
  );

  root.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    const action = button?.dataset.action;
    if (action === 'prev' || action === 'next') {
      if (button!.getAttribute('aria-disabled') === 'true') return;
      const track = button!.closest('.card')!.querySelector<HTMLElement>('.track')!;
      track.scrollBy({
        left: (action === 'next' ? 1 : -1) * track.clientWidth,
        behavior: reduceMotion.matches ? 'instant' : 'smooth',
      });
      return;
    }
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
    restorePhotos();
  }

  return {
    host,
    render,
    /** Keep the panel directly above `anchor` (re-inserting if the page re-rendered it away). */
    place(anchor: Element) {
      if (host.nextElementSibling !== anchor || !host.isConnected) anchor.before(host);
    },
    remove: () => host.remove(),
  };
}
