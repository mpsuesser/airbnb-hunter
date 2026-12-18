import { LOGO } from './panel';
import { createSettings, SETTINGS_CSS } from './settings';

const FILTERS_BUTTON = 'button[aria-label^="Filters"]';
const WIDTH = 440;
const GAP = 12;
const MARGIN = 16;

const FONT = `var(--typography-font-family-cereal-font-family, 'Airbnb Cereal VF', Circular, -apple-system, system-ui, sans-serif)`;

/** Matches Airbnb's Filters pill: 34px tall, 1px #ddd border, black on hover, a black count badge. */
const PILL_CSS = `
  :host { all: initial; display: block; margin-inline-start: 8px; flex: none; }
  .pill {
    all: unset; box-sizing: border-box; position: relative; cursor: pointer;
    display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 8px 12px;
    border: 1px solid #ddd; border-radius: 24px; background: #fff; color: #222;
    font: 500 12px/16px ${FONT}; white-space: nowrap;
    -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
    transition: border-color 150ms ease-out, background-color 150ms ease-out, scale 150ms ease-out;
  }
  .pill:active { scale: 0.97; }
  .pill:focus-visible { outline: 2px solid #222; outline-offset: 2px; }
  .pill[aria-expanded='true'] { border-color: #222; background: #f7f7f7; box-shadow: inset 0 0 0 1px #222; }
  .logo { display: block; width: 16px; height: 16px; flex: none; }
  .badge {
    position: absolute; top: -7px; inset-inline-end: -5px; box-sizing: border-box;
    min-width: 18px; height: 18px; padding: 0 5px; border: 2px solid #fff; border-radius: 9px;
    background: #222; color: #fff; font: 700 10px/14px ${FONT}; text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .badge[hidden] { display: none; }
  @media (hover: hover) { .pill:hover { border-color: #222; } }
`;

const POPOVER_CSS = `
  :host { all: initial; position: fixed; inset: 0; z-index: 2147483000; display: block; pointer-events: none; }
  .popover {
    position: fixed; display: flex; flex-direction: column; overflow: hidden; pointer-events: auto;
    width: ${WIDTH}px; max-width: calc(100vw - ${MARGIN * 2}px);
    border-radius: 16px; background: #fff; color: #222;
    box-shadow: 0 0 0 1px rgb(0 0 0 / 0.04), 0 8px 28px rgb(0 0 0 / 0.16);
    transform-origin: top left; animation: open 150ms cubic-bezier(0.2, 0, 0, 1);
  }
  .popover[hidden] { display: none; }
  .popover:focus { outline: none; }
  @keyframes open { from { opacity: 0; scale: 0.97; } }
  @media (prefers-reduced-motion: reduce) { .popover { animation: none; } }
  ${SETTINGS_CSS}
`;

export interface Menu {
  /** Put the pill after Airbnb's Filters pill (and keep it there); false when the filter bar isn't on the page. */
  place(): boolean;
  /** How many filters are on; shown as the pill's badge. */
  setCount(n: number): void;
  remove(): void;
}

/**
 * Hunter's pill beside Airbnb's Filters pill, and the popover its settings open in.
 * The pill sits in the filter bar (in its own shadow root, away from Airbnb's React tree);
 * the popover hangs off <html> so no ancestor can clip it.
 */
export function createMenu(): Menu {
  // --- Pill ---
  const pillHost = document.createElement('airbnb-hunter-menu');
  const pillShadow = pillHost.attachShadow({ mode: 'open' });
  const pillStyle = document.createElement('style');
  pillStyle.textContent = PILL_CSS;
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'pill';
  pill.setAttribute('aria-haspopup', 'dialog');
  pill.setAttribute('aria-expanded', 'false');
  pill.innerHTML = `${LOGO}<span>Hunter</span><span class="badge" hidden></span>`;
  pillShadow.append(pillStyle, pill);
  const badge = pill.querySelector<HTMLElement>('.badge')!;

  // --- Popover ---
  const popHost = document.createElement('airbnb-hunter-settings');
  const popShadow = popHost.attachShadow({ mode: 'open' });
  const popStyle = document.createElement('style');
  popStyle.textContent = POPOVER_CSS;
  const popover = document.createElement('div');
  popover.className = 'popover';
  popover.hidden = true;
  popover.tabIndex = -1;
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-labelledby', 'hunter-settings-title');
  const settings = createSettings(LOGO, () => close(true));
  popover.append(settings.element);
  popShadow.append(popStyle, popover);

  let count = 0;
  let isOpen = false;
  let frame = 0;

  function position() {
    frame = 0;
    if (!isOpen) return;
    const r = pill.getBoundingClientRect();
    const width = Math.min(WIDTH, innerWidth - MARGIN * 2);
    const left = Math.min(Math.max(r.left, MARGIN), innerWidth - width - MARGIN);
    const top = Math.max(r.bottom + GAP, MARGIN);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
    popover.style.maxHeight = `${Math.max(240, innerHeight - top - MARGIN)}px`;
  }
  const reposition = () => {
    if (!frame) frame = requestAnimationFrame(position);
  };

  function open() {
    if (isOpen) return;
    isOpen = true;
    pill.setAttribute('aria-expanded', 'true');
    document.documentElement.append(popHost);
    popover.hidden = false;
    position();
    void settings.refresh();
    popover.focus({ preventScroll: true });
    addEventListener('resize', reposition);
    addEventListener('scroll', reposition, { capture: true, passive: true });
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
  }

  function close(returnFocus = false) {
    if (!isOpen) return;
    isOpen = false;
    pill.setAttribute('aria-expanded', 'false');
    popover.hidden = true;
    popHost.remove();
    removeEventListener('resize', reposition);
    removeEventListener('scroll', reposition, { capture: true } as EventListenerOptions);
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    if (returnFocus) pill.focus({ preventScroll: true });
  }

  function onOutside(e: PointerEvent) {
    if (!e.composedPath().some((el) => el === popHost || el === pillHost)) close();
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close(true);
    }
  }

  pill.addEventListener('click', () => (isOpen ? close() : open()));
  // Typing in the form must not trigger Airbnb's own keyboard shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress']) {
    popHost.addEventListener(type, (e) => {
      if (!(e.type === 'keydown' && (e as KeyboardEvent).key === 'Escape')) e.stopPropagation();
    });
  }

  function setCount(n: number) {
    count = n;
    badge.hidden = n === 0;
    badge.textContent = String(n);
    pill.setAttribute('aria-label', n ? `Hunter, ${n} ${n === 1 ? 'filter' : 'filters'} on` : 'Hunter');
  }
  setCount(count);

  /** Airbnb's filter bar holds the pill as a flex item; the Filters pill is one of its children. */
  function filterSlot(): Element | null {
    const filters = document.querySelector(FILTERS_BUTTON);
    for (let el = filters?.parentElement ?? null; el && el !== document.body; el = el.parentElement) {
      const parent = el.parentElement;
      if (parent && getComputedStyle(parent).display === 'flex' && parent.children.length > 1) return el;
    }
    return null;
  }

  return {
    place() {
      const slot = filterSlot();
      if (!slot) {
        pillHost.remove();
        close();
        return false;
      }
      // React may rebuild the bar; only touch the DOM when the pill isn't already right after the slot.
      if (slot.nextElementSibling !== pillHost) slot.after(pillHost);
      return true;
    },
    setCount,
    remove() {
      close();
      pillHost.remove();
      popHost.remove();
    },
  };
}
