import type { Pick } from '@/utils/ranking';
import { CAROUSEL_CSS, photoStrip, wireCarousel } from './carousel';

const MAP = '[data-testid="map/GoogleMap"]';
/** Airbnb's own preview card is one at a time; its close button is how it gets dismissed. */
const NATIVE_CLOSE = '[data-testid="listing-card-close-button"]';
const WIDTH = 305;
const MARGIN = 12;

const CSS = `
  :host { all: initial; position: absolute; inset: 0; z-index: 10000; pointer-events: none; display: block; }
  * { box-sizing: border-box; }
  .card {
    --fg: #222; --muted: #6c6c6c; --line: #ddd;
    position: absolute; width: ${WIDTH}px; max-width: calc(100% - ${MARGIN * 2}px); pointer-events: auto;
    border-radius: 20px; background: #fff; color: var(--fg); overflow: hidden;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.2);
    font: 500 15px/19px var(--typography-font-family-cereal-font-family, system-ui, sans-serif);
    animation: appear 100ms ease;
  }
  /* Airbnb's own preview just fades in, where it is. */
  @keyframes appear { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
  ${CAROUSEL_CSS}
  .photo { aspect-ratio: 305 / 197.6; border-radius: 0; background: #ddd; }
  .photo::after { display: none; }
  a.info { display: block; padding: 9px 14px 15px; color: inherit; text-decoration: none; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 22px; }
  .title, .line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rating { flex: none; white-space: nowrap; }
  .line { margin-top: 2px; color: var(--muted); }
  .line + .line { margin-top: 1px; }
  .price { margin-top: 9px; color: var(--muted); }
  .price b { color: var(--fg); font-weight: 500; }
  .close {
    all: initial; position: absolute; top: 14px; inset-inline-end: 12px; z-index: 3; cursor: pointer;
    display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%;
    background: rgb(255 255 255 / 0.95); color: var(--fg);
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.08), 0 2px 4px rgb(0 0 0 / 0.18);
  }
  .close svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 3; overflow: visible; }
  .close:focus-visible, a.info:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
  @media (hover: hover) { .close:hover { background: #fff; scale: 1.06; } a.info:hover .title { text-decoration: underline; } }
`;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "Jan 1 – 29", or "Jan 29 – Feb 26" across months; empty without both dates. */
function stayDates({ check_in, check_out }: Record<string, string>): string {
  const from = new Date(`${check_in}T00:00:00Z`);
  const to = new Date(`${check_out}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return '';
  const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
    d.toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
  const month = { month: 'short', day: 'numeric' } as const;
  const sameMonth = from.getUTCMonth() === to.getUTCMonth();
  return `${fmt(from, month)} – ${fmt(to, sameMonth ? { day: 'numeric' } : month)}`;
}

function priceHtml({ priceParts: p, price }: Pick['listing']): string {
  if (!p.current) return price ? `<div class="price">${esc(price)}</div>` : '';
  return `<div class="price">${p.original ? `<s>${esc(p.original)}</s> ` : ''}<b>${esc(p.current)}</b>${p.qualifier ? ` ${esc(p.qualifier)}` : ''}</div>`;
}

/** Only one preview is open at a time: close Airbnb's own (if it has one on the map) before ours opens. */
function closeAirbnbPreview(map: HTMLElement) {
  const bounds = map.getBoundingClientRect();
  for (const button of document.querySelectorAll<HTMLElement>(NATIVE_CLOSE)) {
    const r = button.getBoundingClientRect();
    const onMap = r.width > 0 && r.x >= bounds.x && r.right <= bounds.right && r.y >= bounds.y && r.bottom <= bounds.bottom;
    if (onMap) button.click();
  }
}

/**
 * The listing preview Airbnb shows on its map when you click a pin, for pins Airbnb didn't draw.
 * `onSelected` reports which listing is open ("" once closed), so its pin can follow.
 */
export function createPreview(onSelected: (id: string | null) => void) {
  const host = document.createElement('airbnb-hunter-preview');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;
  const slot = document.createElement('div');
  shadow.append(style, slot);
  const carousel = wireCarousel(shadow);
  let shownId: string | null = null;
  let holder: HTMLElement | null = null;

  function hide() {
    if (shownId === null && !holder) return;
    shownId = null;
    slot.replaceChildren();
    host.remove();
    holder?.removeEventListener('click', onMapClick, true);
    document.removeEventListener('keydown', onKey);
    holder = null;
    onSelected(null);
  }

  /** A click on the map itself (not our card or pins) dismisses it, like Airbnb's own preview. */
  function onMapClick(e: Event) {
    const path = e.composedPath();
    if (path.includes(host) || path.some((n) => n instanceof Element && n.hasAttribute('data-hunter-pin'))) return;
    hide();
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') hide();
  }

  slot.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.close')) hide();
  });

  return {
    /** Show `pick` centered on its pin (`at`, viewport coordinates), kept inside the map. */
    show({ listing }: Pick, at: { x: number; y: number }) {
      const map = document.querySelector<HTMLElement>(MAP);
      if (!map) return;
      closeAirbnbPreview(map);
      if (holder !== map) {
        holder?.removeEventListener('click', onMapClick, true);
        document.removeEventListener('keydown', onKey);
        holder = map;
        if (getComputedStyle(map).position === 'static') map.style.position = 'relative';
        map.addEventListener('click', onMapClick, true);
        document.addEventListener('keydown', onKey);
      }
      if (!host.isConnected) map.append(host);

      const href = `/rooms/${listing.id}?${new URLSearchParams(listing.linkParams)}`;
      const dates = stayDates(listing.linkParams);
      shownId = listing.id;
      slot.innerHTML = `
        <div class="card" data-id="${esc(listing.id)}">
          ${photoStrip(listing, href)}
          <button type="button" class="close" aria-label="Close preview"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="m6 6 20 20M26 6 6 26" /></svg></button>
          <a class="info" href="${esc(href)}" target="_blank" rel="noopener">
            <div class="row"><span class="title">${esc(listing.title)}</span>${listing.rating ? `<span class="rating">★ ${esc(listing.rating)}</span>` : ''}</div>
            ${listing.subtitle ? `<div class="line">${esc(listing.subtitle)}</div>` : ''}
            ${dates ? `<div class="line">${esc(dates)}</div>` : ''}
            ${priceHtml(listing)}
          </a>
        </div>`;

      // Centered on the pin like Airbnb's, then pulled back inside the map.
      const card = slot.querySelector<HTMLElement>('.card')!;
      const rect = map.getBoundingClientRect();
      const clamp = (v: number, size: number, room: number) =>
        Math.max(MARGIN, Math.min(room - size - MARGIN, v));
      card.style.left = `${clamp(at.x - rect.left - WIDTH / 2, WIDTH, rect.width)}px`;
      card.style.top = `${clamp(at.y - rect.top - card.offsetHeight / 2, card.offsetHeight, rect.height)}px`;

      carousel.restore();
      slot.querySelector<HTMLElement>('.close')?.focus({ preventScroll: true });
      onSelected(listing.id);
    },
    /** Close it when its listing is no longer one of the picks on the map. */
    keepOnly(ids: ReadonlySet<string>) {
      if (shownId && !ids.has(shownId)) hide();
    },
    hide,
  };
}
