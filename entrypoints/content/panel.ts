import type { Pick } from '@/utils/ranking';

export interface PanelState {
  picks: Pick[];
  /** e.g. "Reading descriptions 40/120…"; empty when finished. */
  progress: string;
  /** e.g. "270 homes on 15 pages". */
  scope: string;
  error: string | null;
}

const INITIAL_VISIBLE = 12;

const CSS = `
  :host { all: initial; display: block; margin: 0 0 32px; }
  * { box-sizing: border-box; }
  .panel {
    padding: 18px 20px 20px; border-radius: 16px;
    background: #fdf3e3; color: #0b2447;
    font: 400 14px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
    border: 1px solid #efdfc4;
  }
  header { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
  h2 { margin: 0; font-size: 18px; font-weight: 700; }
  .meta { color: #5b6b82; font-size: 13px; }
  .progress { color: #c2481f; font-size: 13px; font-weight: 600; }
  .actions { margin-left: auto; display: flex; gap: 6px; }
  button {
    all: initial; cursor: pointer; padding: 5px 12px; border-radius: 999px;
    border: 1px solid #e3d2b4; color: #0b2447;
    font: 600 12px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
  }
  button:hover { background: #f6e7cd; }
  .empty, .error { margin: 12px 0 0; color: #5b6b82; font-size: 13px; }
  .error { color: #c2321b; }
  .grid {
    display: grid; gap: 16px; margin-top: 14px;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  }
  a.card { display: block; color: inherit; text-decoration: none; }
  .photo {
    position: relative; aspect-ratio: 4 / 3; border-radius: 12px; overflow: hidden;
    background: #efdfc4;
  }
  .photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .page {
    position: absolute; top: 8px; left: 8px; padding: 2px 8px; border-radius: 999px;
    background: rgb(11 36 71 / 0.8); color: #fff; font-size: 11px; font-weight: 600;
  }
  .name {
    margin-top: 8px; font-weight: 600;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  a.card:hover .name { text-decoration: underline; }
  .line { color: #5b6b82; font-size: 13px; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
  .chip {
    padding: 1px 8px; border-radius: 999px; background: #ff6b4a; color: #fff;
    font-size: 11px; font-weight: 600;
  }
  .collapsed .grid, .collapsed .empty { display: none; }
`;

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

function card(pick: Pick): string {
  const { listing } = pick;
  const href = `/rooms/${listing.id}?${new URLSearchParams(listing.linkParams)}`;
  return `
    <a class="card" href="${esc(href)}" target="_blank" rel="noopener">
      <div class="photo">
        ${listing.photo ? `<img src="${esc(photoUrl(listing.photo))}" alt="" loading="lazy" />` : ''}
        <span class="page">p.${pick.page}</span>
      </div>
      <div class="name">${esc(listing.name || listing.title)}</div>
      <div class="line">${esc(listing.title)}${listing.rating ? ` · ★ ${esc(listing.rating)}` : ''}</div>
      <div class="line">${esc(listing.roomLines.join(' · '))}</div>
      <div class="line">${esc(listing.price)}</div>
      <div class="chips">${pick.matched.map((k) => `<span class="chip">${esc(k)}</span>`).join('')}</div>
    </a>`;
}

/** "Hunter picks": matches from every results page, in a shadow root inserted above the results. */
export function createPanel(onRescan: () => void) {
  const host = document.createElement('airbnb-hunter-picks');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;
  const root = document.createElement('div');
  root.className = 'panel';
  shadow.append(style, root);

  let collapsed = false;
  let showAll = false;
  let last: PanelState | null = null;

  root.addEventListener('click', (e) => {
    const action = (e.target as HTMLElement).closest('button')?.dataset.action;
    if (action === 'rescan') onRescan();
    if (action === 'collapse') collapsed = !collapsed;
    if (action === 'all') showAll = !showAll;
    if (action && last) render(last);
  });

  const head = document.createElement('div');
  const body = document.createElement('div');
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
    set(
      head,
      `
      <header>
        <h2>Hunter picks${state.picks.length ? ` · ${state.picks.length}` : ''}</h2>
        <span class="meta">${esc(state.scope)}</span>
        ${state.progress ? `<span class="progress">${esc(state.progress)}</span>` : ''}
        <div class="actions">
          ${more > 0 && !collapsed ? `<button data-action="all">${showAll ? 'Show fewer' : `Show all ${state.picks.length}`}</button>` : ''}
          <button data-action="rescan">Rescan</button>
          <button data-action="collapse">${collapsed ? 'Expand' : 'Collapse'}</button>
        </div>
      </header>
      ${state.error ? `<p class="error">Couldn't scan this search: ${esc(state.error)}</p>` : ''}`,
    );
    set(
      body,
      visible.length
        ? `<div class="grid">${visible.map(card).join('')}</div>`
        : `<p class="empty">${state.progress ? 'Looking…' : 'No listings mention your keywords.'}</p>`,
    );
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
