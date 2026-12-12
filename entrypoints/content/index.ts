import './style.css';
import { hasActiveFilters, matchesFilters, parseRoomCounts } from '@/utils/listing';
import { filtersItem } from '@/utils/settings';

const CARD_SELECTORS = ['[itemprop="itemListElement"]', '[data-testid="card-container"]'] as const;
const SUBTITLE = '[data-testid="listing-card-subtitle"]';
const HIDDEN_ATTR = 'data-airbnb-hunter-hidden';
const DIM_ATTR = 'data-airbnb-hunter-dim';
const RESCAN_DELAY_MS = 150;

export default defineContentScript({
  matches: ['*://*.airbnb.com/*'],
  async main(ctx) {
    let filters = await filtersItem.getValue();
    let revealHidden = false;
    /** Elements we've marked, and with which attribute. */
    let marked = new Map<Element, string>();

    const pill = createPill(() => {
      revealHidden = !revealHidden;
      apply();
    });

    function setMarks(next: Map<Element, string>) {
      for (const [el, attr] of marked) {
        if (next.get(el) !== attr) el.removeAttribute(attr);
      }
      for (const [el, attr] of next) {
        if (marked.get(el) !== attr) el.setAttribute(attr, '');
      }
      marked = next;
    }

    function apply() {
      const { selector, cards } = findCards();
      if (cards.length === 0 || !hasActiveFilters(filters)) {
        setMarks(new Map());
        pill.update(null);
        return;
      }

      const rejected = new Set(cards.filter((card) => !matchesFilters(readCounts(card), filters)));
      const attr = revealHidden ? DIM_ATTR : HIDDEN_ATTR;
      const next = new Map<Element, string>();
      for (const card of rejected) next.set(hideUnit(card, selector, rejected, cards.length), attr);
      setMarks(next);
      pill.update({ hidden: rejected.size, total: cards.length, revealed: revealHidden });
    }

    let timer: number | undefined;
    function schedule() {
      if (timer !== undefined) return;
      timer = ctx.setTimeout(() => {
        timer = undefined;
        apply();
      }, RESCAN_DELAY_MS);
    }

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    const unwatch = filtersItem.watch((next) => {
      filters = next;
      apply();
    });

    ctx.onInvalidated(() => {
      observer.disconnect();
      unwatch();
      setMarks(new Map());
      pill.remove();
    });

    apply();
  },
});

function findCards(): { selector: string; cards: HTMLElement[] } {
  for (const selector of CARD_SELECTORS) {
    const cards = [...document.querySelectorAll<HTMLElement>(selector)];
    if (cards.length > 0) return { selector, cards };
  }
  return { selector: CARD_SELECTORS[0], cards: [] };
}

function readCounts(card: HTMLElement) {
  const subtitles = card.querySelectorAll<HTMLElement>(SUBTITLE);
  const sources = subtitles.length > 0 ? [...subtitles] : [card];
  return parseRoomCounts(sources.flatMap(textRuns));
}

/**
 * The text of each element under `root`, one entry per element, built from its
 * own text nodes. Unlike innerText this needs no layout and still works on
 * cards we've hidden with display: none.
 */
function textRuns(root: Element): string[] {
  const runs: string[] = [];
  for (const el of [root, ...root.querySelectorAll('*')]) {
    let text = '';
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) text += node.nodeValue;
    }
    if (text.trim()) runs.push(text);
  }
  return runs;
}

/**
 * The element to hide for a rejected card: climb from the card while every
 * card inside the ancestor is also rejected, so grid cells (and whole
 * carousels of rejected cards) collapse instead of leaving gaps. Never climb
 * to the container that holds every card on the page.
 */
function hideUnit(card: HTMLElement, selector: string, rejected: Set<HTMLElement>, total: number): Element {
  let el: Element = card;
  for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const inner = parent.querySelectorAll<HTMLElement>(selector);
    if (inner.length >= total) break;
    if (![...inner].every((c) => rejected.has(c))) break;
    el = parent;
  }
  return el;
}

const PILL_CSS = `
  :host { all: initial; }
  .pill {
    position: fixed; left: 16px; bottom: 16px; z-index: 2147483000;
    display: flex; align-items: center; gap: 10px;
    padding: 8px 8px 8px 14px; border-radius: 999px;
    background: #0b2447; color: #fdf3e3;
    font: 600 13px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
  }
  .pill[hidden] { display: none; }
  button {
    all: initial; cursor: pointer; padding: 5px 12px; border-radius: 999px;
    background: #ff6b4a; color: #fff;
    font: 600 12px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
  }
  button:disabled { cursor: default; opacity: 0.4; }
`;

/** The status pill lives in its own shadow root on <html>, outside Airbnb's React tree. */
function createPill(onToggle: () => void) {
  const host = document.createElement('airbnb-hunter-pill');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = PILL_CSS;

  const pill = document.createElement('div');
  pill.className = 'pill';
  pill.hidden = true;
  const label = document.createElement('span');
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', onToggle);
  pill.append(label, button);
  shadow.append(style, pill);
  document.documentElement.append(host);

  return {
    remove: () => host.remove(),
    update(state: { hidden: number; total: number; revealed: boolean } | null) {
      pill.hidden = state === null;
      if (!state) return;
      label.textContent = `Hunter: ${state.revealed ? 'dimming' : 'hiding'} ${state.hidden} of ${state.total}`;
      button.textContent = state.revealed ? 'Hide' : 'Show';
      button.disabled = state.hidden === 0;
    },
  };
}
