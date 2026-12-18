import './style.css';
import { DIRECTIONS, hasGeoLimits } from '@/utils/geo';
import { FILTER_FIELDS, parseRoomCounts, matchesFilters, hasActiveFilters } from '@/utils/listing';
import { listingText, makeJudge, rankPicks, type HuntEntry } from '@/utils/ranking';
import { excludedPlacesItem, filtersItem, geoItem, keywordsItem } from '@/utils/settings';
import { Hunt, isSearchPage, searchKey } from './hunt';
import { count, createPanel } from './panel';
import { createMenu } from './menu';
import { createMapPins, MAP_MARKER } from './pins';
import { createPreview } from './preview';

const CARD_SELECTORS = ['[itemprop="itemListElement"]', '[data-testid="card-container"]'] as const;
const SUBTITLE = '[data-testid="listing-card-subtitle"]';
const HIDDEN_ATTR = 'data-airbnb-hunter-hidden';
const DIM_ATTR = 'data-airbnb-hunter-dim';
const MATCH_ATTR = 'data-airbnb-hunter-match';
const RESCAN_DELAY_MS = 150;

export default defineContentScript({
  matches: ['*://*.airbnb.com/*'],
  async main(ctx) {
    let [filters, keywords, geo, places] = await Promise.all([
      filtersItem.getValue(),
      keywordsItem.getValue(),
      geoItem.getValue(),
      excludedPlacesItem.getValue(),
    ]);
    let settingsVersion = 0;
    let revealHidden = false;
    let hunt: Hunt | null = null;
    let renderedPanel = '';
    /** Elements we've marked, and with which attribute. */
    let marked = new Map<Element, string>();

    const pill = createPill(() => {
      revealHidden = !revealHidden;
      apply();
    });
    const menu = createMenu();
    const preview = createPreview((id) => mapPins.setSelected(id));
    const mapPins = createMapPins({
      onSelect: (pick, at) => preview.show(pick, at),
      onShown: (picks) => preview.keepOnly(new Set(picks.map((p) => p.listing.id))),
    });
    const panel = createPanel(
      () => {
        hunt?.stop();
        hunt = null;
        apply();
      },
      {
        onShown: (picks) => mapPins.show(picks),
        onActive: (id) => mapPins.setActive(id),
        onToggleHidden: () => {
          revealHidden = !revealHidden;
          apply();
        },
      },
    );

    function setMarks(next: Map<Element, string>) {
      for (const [el, attr] of marked) {
        if (next.get(el) !== attr) el.removeAttribute(attr);
      }
      for (const [el, attr] of next) {
        if (marked.get(el) !== attr) el.setAttribute(attr, '');
      }
      marked = next;
    }

    /**
     * The hunt collects every results page: needed for keywords (descriptions),
     * location (coordinates) and map pins (coordinates → listing).
     */
    function syncHunt(url: URL, onSearch: boolean, needed: boolean) {
      if (!needed) {
        hunt?.stop();
        hunt = null;
        return;
      }
      if (onSearch && hunt?.key !== searchKey(url)) {
        hunt?.stop();
        hunt = new Hunt(url, schedule);
        void hunt.start();
      }
    }

    function apply() {
      // Reloading or updating the extension orphans this script; WXT doesn't always notice, so check here.
      if (!extensionAlive()) return teardown();
      const url = new URL(location.href);
      const onSearch = isSearchPage(url);
      const hasKeywords = keywords.include.length + keywords.exclude.length > 0;
      const geoOn = hasGeoLimits(geo) || places.length > 0;
      const roomFiltersOn = hasActiveFilters(filters);
      const anyFilter = roomFiltersOn || hasKeywords || geoOn;
      const { selector, cards } = findCards();
      if (cards.length > 0) syncHunt(url, onSearch, anyFilter);

      const judge = makeJudge({ filters, keywords, geo, places });
      const description = (id: string | null) => (id && hunt?.descriptions.get(id)) || '';

      // Current page: hide rejects, move matches to the front of the grid.
      const rejected = new Set<HTMLElement>();
      const rejectedIds = new Set<string>();
      const matched: HTMLElement[] = [];
      for (const card of cards) {
        const id = cardId(card);
        const runs = textRuns(card);
        const roomsOk = !roomFiltersOn || matchesFilters(readCounts(card), filters);
        const entry = id ? hunt?.entries.get(id) : undefined;
        // Location: the card's own label ("…, Mexico") counts right away; coordinates arrive with the hunt.
        const geoOk = !geoOn || (!judge.labelsExcluded(runs) && (!entry || judge.geo(entry.listing)));
        const text = judge.text(`${runs.join('\n')}\n${description(id)}`);
        if (!roomsOk || !geoOk || text.excluded.length > 0) {
          rejected.add(card);
          if (id) rejectedIds.add(id);
        } else if (text.matched.length > 0) matched.push(card);
      }

      /** Same verdict as a card, for listings known only from the hunt (map pins). */
      const rejects = ({ listing }: HuntEntry) =>
        rejectedIds.has(listing.id) ||
        (roomFiltersOn && !judge.rooms(listing.roomLines)) ||
        (geoOn && !judge.geo(listing)) ||
        judge.text(listingText(listing, hunt?.descriptions.get(listing.id))).excluded.length > 0;

      const next = new Map<Element, string>();
      const hideAttr = revealHidden ? DIM_ATTR : HIDDEN_ATTR;
      for (const card of rejected) next.set(hideUnit(card, selector, rejected, cards.length), hideAttr);
      for (const card of matched) next.set(cellOf(card, selector), MATCH_ATTR);
      if (hunt && anyFilter) {
        const byPosition = new Map<string, HuntEntry>();
        for (const entry of hunt.entries.values()) {
          const c = entry.listing.coordinate;
          if (c) byPosition.set(`${c.lat},${c.lng}`, entry);
        }
        for (const marker of document.querySelectorAll(MAP_MARKER)) {
          const entry = byPosition.get(marker.getAttribute('position') ?? '');
          if (entry && rejects(entry)) next.set(marker, hideAttr);
        }
      }
      setMarks(next);

      const active = cards.length > 0 && (roomFiltersOn || hasKeywords || geoOn);
      const status: PillState | null = active
        ? { hidden: rejected.size, total: cards.length, matched: matched.length, revealed: revealHidden }
        : null;

      // Every page: fetch descriptions for listings that could still be picks, current page first.
      if (hunt && hunt.entries.size > 0 && hasKeywords) {
        const onPage = new Set(cards.map(cardId));
        const candidates = [...hunt.entries.values()]
          .filter(({ listing }) => judge.rooms(listing.roomLines) && judge.geo(listing))
          .filter(({ listing }) => judge.text(`${listing.name}\n${listing.title}\n${listing.subtitle}`).excluded.length === 0)
          .map(({ listing }) => listing.id)
          .sort((a, b) => Number(onPage.has(b)) - Number(onPage.has(a)));
        void hunt.want(candidates);
      }

      // Hunter's pill sits beside Airbnb's Filters pill; its badge counts what's switched on.
      menu.setCount(
        FILTER_FIELDS.filter((f) => filters[f].enabled).length +
          Number(keywords.include.length > 0) +
          Number(keywords.exclude.length > 0) +
          places.length +
          DIRECTIONS.filter((d) => geo[d].enabled).length,
      );
      menu.place();

      // With the picks panel up, the hidden-listings status lives in its header; otherwise it floats.
      const inPanel = renderPanel(cards, selector, onSearch, status);
      pill.update(inPanel ? null : status);
      mapPins.syncNative();
    }

    function renderPanel(cards: HTMLElement[], selector: string, onSearch: boolean, status: PillState | null): boolean {
      if (!hunt || !onSearch || cards.length === 0 || keywords.include.length === 0) {
        panel.remove();
        renderedPanel = '';
        return false;
      }
      panel.place(resultsContainer(cards, selector));

      const stamp = `${hunt.key}#${hunt.version}#${settingsVersion}#${JSON.stringify(status)}`;
      if (stamp === renderedPanel) return true;
      renderedPanel = stamp;

      const descDone = hunt.descriptionsDone;
      let progress = '';
      if (hunt.paused) progress = 'Airbnb is getting too many requests. Hunter for Airbnb will continue shortly…';
      else if (!hunt.error && !hunt.pagesDone)
        progress = hunt.pagesTotal ? `Scanning page ${hunt.pagesLoaded} of ${hunt.pagesTotal}…` : 'Scanning results…';
      else if (descDone < hunt.descriptionsWanted) progress = `Reading descriptions ${descDone} of ${hunt.descriptionsWanted}…`;

      const failed = hunt.pagesFailed ? ` (${hunt.pagesFailed} didn’t load)` : '';
      panel.render({
        picks: rankPicks(hunt.entries.values(), hunt.descriptions, { filters, keywords, geo, places }),
        progress,
        scope: `${count(hunt.entries.size, 'home', 'homes')} on ${count(hunt.pagesLoaded, 'page', 'pages')}${failed}`,
        error: hunt.error,
        keywords: keywords.include,
        status,
      });
      return true;
    }

    let timer: number | undefined;
    function schedule() {
      if (timer !== undefined) return;
      // Plain setTimeout: an invalidated ctx silently drops its timers, which would freeze us before teardown.
      timer = window.setTimeout(() => {
        timer = undefined;
        apply();
      }, RESCAN_DELAY_MS);
    }

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    const unwatchFilters = filtersItem.watch((next) => {
      filters = next;
      settingsVersion++;
      apply();
    });
    const unwatchKeywords = keywordsItem.watch((next) => {
      keywords = next;
      settingsVersion++;
      apply();
    });
    const unwatchGeo = geoItem.watch((next) => {
      geo = next;
      settingsVersion++;
      apply();
    });
    const unwatchPlaces = excludedPlacesItem.watch((next) => {
      places = next;
      settingsVersion++;
      apply();
    });

    let tornDown = false;
    function teardown() {
      if (tornDown) return;
      tornDown = true;
      observer.disconnect();
      if (timer !== undefined) clearTimeout(timer);
      for (const unwatch of [unwatchFilters, unwatchKeywords, unwatchGeo, unwatchPlaces]) {
        try {
          unwatch();
        } catch {
          // The extension is already gone; nothing left to unwatch.
        }
      }
      hunt?.stop();
      setMarks(new Map());
      pill.remove();
      menu.remove();
      panel.remove();
      mapPins.clear();
      preview.hide();
    }
    ctx.onInvalidated(teardown);

    apply();
  },
});

function extensionAlive(): boolean {
  try {
    return Boolean(browser.runtime?.id);
  } catch {
    return false;
  }
}

function findCards(): { selector: string; cards: HTMLElement[] } {
  for (const selector of CARD_SELECTORS) {
    const cards = [...document.querySelectorAll<HTMLElement>(selector)];
    if (cards.length > 0) return { selector, cards };
  }
  return { selector: CARD_SELECTORS[0], cards: [] };
}

function cardId(card: HTMLElement): string | null {
  const href =
    card.querySelector<HTMLMetaElement>('meta[itemprop="url"]')?.content ??
    card.querySelector<HTMLAnchorElement>('a[href*="/rooms/"]')?.getAttribute('href') ??
    '';
  return href.match(/\/rooms\/(\d+)/)?.[1] ?? null;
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

/** The outermost ancestor holding only this card: its grid cell. */
function cellOf(card: HTMLElement, selector: string): Element {
  let el: Element = card;
  for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (parent.querySelectorAll(selector).length > 1) break;
    el = parent;
  }
  return el;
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

/** The innermost element containing every card on the page. */
function resultsContainer(cards: HTMLElement[], selector: string): Element {
  let el: Element = cards[0]!;
  while (el.parentElement && el.querySelectorAll(selector).length < cards.length) el = el.parentElement;
  return el;
}

/** Navy pill; navy text on the button's Airbnb pink measures 6.23:1. */
const PILL_CSS = `
  :host { all: initial; }
  .pill {
    position: fixed; inset-inline-start: 16px; bottom: 16px; z-index: 2147483000;
    display: flex; align-items: center; gap: 12px;
    padding: 6px 6px 6px 16px; border-radius: 999px; border: 1px solid transparent;
    background: #0b2447; color: #fdf3e3;
    font: 500 13px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
    font-variant-numeric: tabular-nums;
    -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.2), 0 6px 20px rgb(0 0 0 / 0.22);
  }
  .pill[hidden] { display: none; }
  b { font-weight: 700; }
  button {
    all: initial; cursor: pointer; padding: 6px 12px; border-radius: 999px;
    background: #ff7a92; color: #0b2447;
    font: 650 12px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif;
    transition: background-color 150ms ease-out, scale 150ms ease-out;
  }
  button[hidden] { display: none; }
  button:active { scale: 0.96; }
  button:focus-visible { outline: 2px solid #fdf3e3; outline-offset: 2px; }
  @media (hover: hover) {
    button:hover { background: #ff9aad; }
  }
`;

export interface PillState {
  hidden: number;
  total: number;
  matched: number;
  revealed: boolean;
}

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
  label.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.type = 'button';
  button.addEventListener('click', onToggle);
  pill.append(label, button);
  shadow.append(style, pill);
  document.documentElement.append(host);

  let lastText = '';
  return {
    remove: () => host.remove(),
    update(state: PillState | null) {
      pill.hidden = state === null;
      if (!state) return;
      const verb = state.revealed ? 'is dimming' : 'is hiding';
      const matches = state.matched ? ` · ${count(state.matched, 'match', 'matches')} on top` : '';
      const text = `${verb} ${state.hidden} of ${count(state.total, 'listing', 'listings')}${matches}`;
      // Only touch the live region when the words change, so screen readers aren't spammed.
      if (text !== lastText) {
        label.innerHTML = '';
        const brand = document.createElement('b');
        brand.textContent = 'Hunter for Airbnb';
        label.append(brand, ` ${text}`); // "Hunter for Airbnb is hiding 15 of 18 listings · 5 matches on top"
        lastText = text;
      }
      button.hidden = state.hidden === 0;
      button.textContent = state.revealed ? 'Hide them' : 'Show them';
    },
  };
}
