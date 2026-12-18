const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Needs --fg and --line on the host. */
export const CAROUSEL_CSS = `
  a.slide { display: block; color: inherit; text-decoration: none; }
  .track {
    display: flex; width: 100%; height: 100%; overflow-x: auto; scroll-snap-type: x mandatory;
    scrollbar-width: none; overscroll-behavior-x: contain;
  }
  .track::-webkit-scrollbar { display: none; }
  a.slide { flex: 0 0 100%; height: 100%; scroll-snap-align: start; scroll-snap-stop: always; }
  .nav {
    position: absolute; top: 50%; z-index: 2; translate: 0 -50%;
    display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border-radius: 50%;
    border: 0; background: rgb(255 255 255 / 0.92); color: var(--fg); cursor: pointer;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.08), 0 2px 4px rgb(0 0 0 / 0.18);
    opacity: 0; pointer-events: none;
    transition: opacity 150ms ease-out, scale 150ms ease-out;
  }
  .nav svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 4; overflow: visible; }
  .nav.prev { inset-inline-start: 12px; }
  .nav.next { inset-inline-end: 12px; }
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
  .nav:focus-visible { outline: 2px solid var(--fg); outline-offset: 1px; }
  @media (prefers-reduced-motion: reduce) { .nav { transition: none; } }
  @media (hover: hover) {
    .nav:hover { background: #fff; scale: 1.06; }
    .photo:hover .nav { opacity: 1; pointer-events: auto; }
  }
`;

export function photoUrl(url: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set('im_w', '480');
    return u.href;
  } catch {
    return url;
  }
}

const chevron = (d: string) => `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${d}" /></svg>`;

/** A listing's photo strip: scroll-snap track, previous/next arrows, dots, and an optional badge. */
export function photoStrip(
  listing: { name: string; title: string; photos: string[] },
  href: string,
  badge = '',
): string {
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
        ${badge ? `<span class="page">${esc(badge)}</span>` : ''}
        ${
          many
            ? `<button type="button" class="nav prev" data-action="prev" aria-label="Previous photo" aria-disabled="true" tabindex="-1">${chevron('M20 28 8.7 16.7a1 1 0 0 1 0-1.4L20 4')}</button>
        <button type="button" class="nav next" data-action="next" aria-label="Next photo">${chevron('m12 4 11.3 11.3a1 1 0 0 1 0 1.4L12 28')}</button>
        <div class="dots" aria-hidden="true">${listing.photos.map((_, i) => `<span class="dot${i === 0 ? ' on' : ''}"></span>`).join('')}</div>`
            : ''
        }
      </div>`;
}

/**
 * Makes every `.card` under the shadow root's photo strips work: arrows scroll, dots follow, and the
 * photo each card shows (by its `data-id`) survives a re-render.
 */
export function wireCarousel(shadow: ShadowRoot) {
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

  shadow.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    const action = button?.dataset.action;
    if (action !== 'prev' && action !== 'next') return;
    e.stopPropagation();
    if (button!.getAttribute('aria-disabled') === 'true') return;
    const track = button!.closest('.card')!.querySelector<HTMLElement>('.track')!;
    track.scrollBy({
      left: (action === 'next' ? 1 : -1) * track.clientWidth,
      behavior: reduceMotion.matches ? 'instant' : 'smooth',
    });
  });

  return { restore: restorePhotos };
}
