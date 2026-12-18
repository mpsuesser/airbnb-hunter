import { DEFAULT_FILTERS, FILTER_FIELDS, type FilterField, type Filters } from '@/utils/listing';
import {
  axisOf,
  DEFAULT_GEO,
  DIRECTIONS,
  formatDegrees,
  parseDegrees,
  type Direction,
  type GeoFilters,
} from '@/utils/geo';
import { DEFAULT_KEYWORDS, parseKeywordList, type Keywords } from '@/utils/keywords';
import {
  DEFAULT_EXCLUDED_PLACES,
  placeFromNominatim,
  polygonThreshold,
  type ExcludedPlace,
  type NominatimResult,
} from '@/utils/places';
import { excludedPlacesItem, filtersItem, geoItem, keywordsItem } from '@/utils/settings';
import type { NominatimReply } from '../background';

const DIRECTION_LABEL: Record<Direction, string> = {
  south: 'Nothing south of',
  north: 'Nothing north of',
  west: 'Nothing west of',
  east: 'Nothing east of',
};

const FIELD_META: Record<FilterField, { label: string; step: number }> = {
  bedrooms: { label: 'Bedrooms', step: 1 },
  bathrooms: { label: 'Bathrooms', step: 0.5 },
  beds: { label: 'Beds', step: 1 },
};

const CLOSE_ICON =
  '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="m6 6 20 20M26 6 6 26"/></svg>';
const REMOVE_ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4.5 4.5l7 7m0-7l-7 7"/></svg>';
/** Airbnb's own checkbox tick. */
const TICK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23fff' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12.5 4.5 4.5L19 7.5'/%3E%3C/svg%3E\")";

/*
 * Airbnb's own palette and shapes (filters modal): #222 ink, #6a6a6a secondary text (5.3:1 on white),
 * #ddd hairlines, 8px fields, black checkboxes and buttons. --field is #8a8a8a: 3.4:1 on white (WCAG 1.4.11).
 * Font sizes stay in px: rem here would follow Airbnb's root size, not the reader's.
 */
export const SETTINGS_CSS = `
  .settings {
    --fg: #222; --muted: #6a6a6a; --line: #ddd; --field: #8a8a8a; --hover: #f7f7f7; --danger: #c13515;
    display: flex; flex-direction: column; min-height: 0; max-height: inherit;
    color: var(--fg);
    font: 400 14px/20px var(--typography-font-family-cereal-font-family, 'Airbnb Cereal VF', Circular, -apple-system, system-ui, sans-serif);
    -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
  }
  .settings * { box-sizing: border-box; }
  .settings header {
    flex: none; display: flex; align-items: center; gap: 10px; padding: 14px 16px 14px 24px;
    border-block-end: 1px solid var(--line);
  }
  .settings .logo { flex: none; width: 24px; height: 24px; }
  .settings h1 { margin: 0; font-size: 16px; font-weight: 600; line-height: 20px; flex: 1; }
  .settings .scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 24px; }
  .settings section { padding-block: 24px; }
  .settings section + section { border-block-start: 1px solid var(--line); }
  .settings h2 { margin: 0 0 16px; font-size: 18px; font-weight: 600; line-height: 24px; }
  .settings h3 { margin: 0 0 8px; font-size: 14px; font-weight: 600; }

  .settings button { all: unset; box-sizing: border-box; cursor: pointer; font: inherit; }
  .settings button:focus-visible, .settings input:focus-visible, .settings textarea:focus-visible {
    outline: 2px solid var(--fg); outline-offset: 2px;
  }
  .settings button:disabled { cursor: default; opacity: 0.5; }
  .settings .iconbtn {
    flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%;
    transition: background-color 150ms ease-out;
  }
  .settings .iconbtn svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; overflow: visible; }

  .settings input[type='text'], .settings input[type='number'], .settings textarea {
    width: 100%; margin: 0; padding: 10px 12px; border: 1px solid var(--field); border-radius: 8px;
    background: #fff; color: inherit; font: inherit; outline-offset: 0;
    transition: border-color 150ms ease-out;
  }
  .settings input[type='text'], .settings input[type='number'] { height: 44px; }
  .settings textarea { resize: vertical; min-height: 64px; }
  .settings input:focus, .settings textarea:focus { border-color: var(--fg); outline: 1px solid var(--fg); outline-offset: 0; }
  .settings input:disabled { background: var(--hover); color: var(--muted); border-color: var(--line); }
  .settings input[aria-invalid='true'] { border-color: var(--danger); outline-color: var(--danger); }
  .settings ::placeholder { color: var(--muted); opacity: 1; }
  .settings input[type='number'] { appearance: textfield; -moz-appearance: textfield; text-align: center; padding-inline: 4px; font-variant-numeric: tabular-nums; }
  .settings input[type='number']::-webkit-inner-spin-button { display: none; }

  .settings .check { display: flex; align-items: center; gap: 12px; cursor: pointer; font-weight: 500; }
  .settings .check input {
    appearance: none; -webkit-appearance: none; flex: none; width: 24px; height: 24px; margin: 0; padding: 0;
    border: 1px solid var(--field); border-radius: 6px; background: #fff center / 100% no-repeat; cursor: pointer;
    transition: background-color 150ms ease-out, border-color 150ms ease-out;
  }
  .settings .check input:checked { background-color: var(--fg); background-image: ${TICK}; border-color: var(--fg); }
  .settings .check input:focus-visible { outline-offset: 2px; }

  .settings .rooms { display: grid; gap: 16px; }
  .settings .range { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; }
  .settings .bounds { display: flex; align-items: center; gap: 8px; }
  .settings .bounds input { width: 64px; }
  .settings .to { color: var(--muted); font-size: 13px; }

  .settings .field { display: grid; gap: 8px; font-weight: 500; }
  .settings .field + .field { margin-block-start: 16px; }
  .settings .field textarea { font-weight: 400; }
  .settings .hint { margin: 12px 0 0; color: var(--muted); font-size: 13px; line-height: 18px; text-wrap: pretty; }
  .settings .error, .settings .place-status { margin: 12px 0 0; font-size: 13px; line-height: 18px; text-wrap: pretty; }
  .settings .error { color: var(--danger); }
  .settings .error:empty, .settings .place-status:empty { display: none; }
  .settings .place-status { color: var(--muted); }
  .settings .place-status.bad, .settings .resolved.bad { color: var(--danger); }

  .settings .places { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; padding: 0; list-style: none; }
  .settings .place {
    display: inline-flex; align-items: center; gap: 6px; max-width: 100%;
    padding: 4px 4px 4px 14px; border: 1px solid var(--line); border-radius: 999px;
  }
  .settings .place-name { font-weight: 500; overflow-wrap: anywhere; }
  .settings .place-kind { color: var(--muted); font-size: 12px; white-space: nowrap; }
  .settings .places .none { color: var(--muted); }
  .settings .remove { display: grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: 50%; color: var(--muted); transition: background-color 150ms ease-out; }
  .settings .remove svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
  .settings .add-place { display: flex; gap: 8px; }
  .settings .add-place input { flex: 1; min-width: 0; }
  .settings .solid {
    flex: none; padding: 0 20px; height: 44px; display: inline-flex; align-items: center; border-radius: 8px;
    background: var(--fg); color: #fff; font-weight: 600;
    transition: background-color 150ms ease-out, scale 150ms ease-out;
  }
  .settings .solid:not(:disabled):active { scale: 0.97; }

  .settings .limits { display: grid; gap: 14px; margin-block-start: 24px; }
  .settings .limit { display: grid; grid-template-columns: minmax(0, 1fr) 168px; align-items: center; column-gap: 12px; row-gap: 4px; }
  .settings .resolved { grid-column: 2; color: var(--muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }

  /* Airbnb's own filters footer: a hairline ring plus a soft shadow cast up over the scrolling content. */
  .settings footer {
    position: relative; z-index: 1; background: #fff;
    flex: none; display: flex; align-items: center; gap: 12px; padding: 16px 24px;
    border-block-start: 1px solid transparent;
    box-shadow: 0 -2px 16px 0 rgb(0 0 0 / 0.16), 0 0 0 1px rgb(0 0 0 / 0.04);
  }
  .settings .status { flex: 1; min-width: 0; color: var(--muted); font-size: 13px; text-align: end; }
  .settings .link { text-decoration: underline; font-weight: 600; padding: 8px 0; border-radius: 4px; }
  .settings .link.armed { color: var(--danger); }

  @media (hover: hover) {
    .settings .iconbtn:hover, .settings .remove:hover { background: var(--hover); }
    .settings .remove:hover { color: var(--fg); }
    .settings .check input:not(:checked):not(:disabled):hover { border-color: var(--fg); }
    .settings .solid:not(:disabled):hover { background: #000; }
    .settings .link:hover { color: #000; }
  }
`;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Asks OpenStreetMap's Nominatim through the background page, outside Airbnb's own network rules. */
async function nominatim(params: URLSearchParams): Promise<NominatimResult[]> {
  let reply: NominatimReply | undefined;
  try {
    reply = await browser.runtime.sendMessage({ type: 'hunter:nominatim', query: params.toString() });
  } catch {
    reply = undefined;
  }
  if (!reply || 'network' in reply) throw new TypeError('network');
  if (!reply.ok) throw new Error(`OpenStreetMap didn't answer (error ${reply.status}). Wait a moment and try again.`);
  return reply.body as NominatimResult[];
}

/**
 * The settings form: the same controls the toolbar popup used to hold, now shown in a popover
 * beside Airbnb's Filters pill. Saves on every change. `refresh` re-reads storage when it opens.
 */
export function createSettings(logo: string, onClose: () => void) {
  const root = document.createElement('div');
  root.className = 'settings';
  root.innerHTML = `
    <header>
      ${logo}
      <h1 id="hunter-settings-title">Hunter for Airbnb</h1>
      <button type="button" class="iconbtn" data-action="close" aria-label="Close">${CLOSE_ICON}</button>
    </header>
    <form id="filters" class="scroll" novalidate>
      <section aria-labelledby="rooms-title">
        <h2 id="rooms-title">Rooms</h2>
        <div class="rooms">
          ${FILTER_FIELDS.map((field) => {
            const { label, step } = FIELD_META[field];
            return `
            <div class="range">
              <label class="check">
                <input type="checkbox" name="${field}-enabled" />
                <span>${label}</span>
              </label>
              <div class="bounds">
                <input type="number" name="${field}-min" min="0" step="${step}" inputmode="decimal" aria-label="${label} minimum" aria-describedby="range-error" />
                <span class="to" aria-hidden="true">to</span>
                <input type="number" name="${field}-max" min="0" step="${step}" inputmode="decimal" aria-label="${label} maximum" aria-describedby="range-error" />
              </div>
            </div>`;
          }).join('')}
          <div class="range">
            <label class="check">
              <input type="checkbox" name="hideUnknown" />
              <span>Hide listings without room counts, like hotels</span>
            </label>
          </div>
        </div>
        <p class="error" id="range-error" role="alert"></p>
      </section>

      <section aria-labelledby="keywords-title">
        <h2 id="keywords-title">Keywords</h2>
        <label class="field">
          <span>Prioritize listings mentioning</span>
          <textarea name="include" rows="2" spellcheck="false" placeholder="loft, vaulted ceiling"></textarea>
        </label>
        <label class="field">
          <span>Hide listings mentioning</span>
          <textarea name="exclude" rows="2" spellcheck="false" placeholder="guesthouse"></textarea>
        </label>
        <p class="hint">Separate with commas. Hunter for Airbnb reads names and full descriptions on every results page.</p>
      </section>

      <section aria-labelledby="location-title">
        <h2 id="location-title">Location</h2>
        <h3 id="places-title">Nothing in</h3>
        <ul class="places" aria-labelledby="places-title"></ul>
        <div class="add-place">
          <input type="text" name="place-query" aria-labelledby="places-title" placeholder="Las Vegas, NV" autocomplete="off" spellcheck="false" />
          <button type="button" id="add-place" class="solid">Add</button>
        </div>
        <p class="place-status" role="status"></p>
        <div class="limits">
          ${DIRECTIONS.map(
            (d) => `
            <div class="limit">
              <label class="check">
                <input type="checkbox" name="${d}-enabled" />
                <span>${DIRECTION_LABEL[d]}</span>
              </label>
              <input type="text" name="${d}-place" spellcheck="false" autocomplete="off" aria-label="${DIRECTION_LABEL[d]}" aria-describedby="resolved-${d}" />
              <span class="resolved" id="resolved-${d}" data-for="${d}"></span>
            </div>`,
          ).join('')}
        </div>
        <p class="hint">Enter a city, state, country or a coordinate like 37.54. Places come from OpenStreetMap. A listing is out when it sits inside the place, or when Airbnb names the place in its location.</p>
      </section>
    </form>
    <footer>
      <button type="button" class="link" id="reset">Reset all</button>
      <span class="status" role="status"></span>
      <button type="button" class="solid" data-action="close">Done</button>
    </footer>
  `;

  const form = root.querySelector<HTMLFormElement>('#filters')!;
  const errorEl = root.querySelector<HTMLParagraphElement>('#range-error')!;
  const statusEl = root.querySelector<HTMLSpanElement>('.status')!;
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const textarea = (name: string) => form.elements.namedItem(name) as HTMLTextAreaElement;

  root.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-action="close"]')) onClose();
  });

  function renderKeywords(keywords: Keywords) {
    textarea('include').value = keywords.include.join(', ');
    textarea('exclude').value = keywords.exclude.join(', ');
  }

  function readKeywords(): Keywords {
    return {
      include: parseKeywordList(textarea('include').value),
      exclude: parseKeywordList(textarea('exclude').value),
    };
  }

  let geo: GeoFilters = DEFAULT_GEO;
  const resolvedEl = (d: Direction) => root.querySelector<HTMLSpanElement>(`.resolved[data-for="${d}"]`)!;

  function renderGeo(next: GeoFilters) {
    geo = next;
    for (const d of DIRECTIONS) {
      const { enabled, place, value } = next[d];
      input(`${d}-enabled`).checked = enabled;
      input(`${d}-place`).value = place;
      input(`${d}-place`).disabled = !enabled;
      const el = resolvedEl(d);
      el.textContent = formatDegrees(value, d);
      el.classList.remove('bad');
    }
  }

  /** A typed coordinate, or the first OpenStreetMap match for a place name. */
  async function lookUp(text: string, direction: Direction): Promise<number | null> {
    const degrees = parseDegrees(text);
    if (degrees !== null) return degrees;
    const [hit] = await nominatim(new URLSearchParams({ q: text, format: 'jsonv2', limit: '1', 'accept-language': 'en' }));
    if (!hit) return null;
    const h = hit as unknown as { lat: string; lon: string };
    const value = Number(axisOf(direction) === 'lat' ? h.lat : h.lon);
    return Number.isFinite(value) ? value : null;
  }

  // --- "Nothing in" places ---

  let places: ExcludedPlace[] = DEFAULT_EXCLUDED_PLACES;
  const placeList = root.querySelector<HTMLUListElement>('.places')!;
  const placeStatus = root.querySelector<HTMLParagraphElement>('.place-status')!;
  const addButton = root.querySelector<HTMLButtonElement>('#add-place')!;

  function renderPlaces(next: ExcludedPlace[]) {
    places = next;
    placeList.innerHTML = next.length
      ? next
          .map(
            (p, i) => `
          <li class="place">
            <span class="place-name">${esc(p.display)}</span>
            <span class="place-kind">${esc(p.kind)}${p.shape ? '' : ' · name only'}</span>
            <button type="button" class="remove" data-index="${i}" aria-label="Remove ${esc(p.display)}">${REMOVE_ICON}</button>
          </li>`,
          )
          .join('')
      : '<li class="none">No places excluded yet. Add a city, state or country.</li>';
  }

  async function search(query: string, threshold: number): Promise<NominatimResult | null> {
    const [hit] = await nominatim(
      new URLSearchParams({
        q: query,
        format: 'jsonv2',
        limit: '1',
        addressdetails: '1',
        'accept-language': 'en',
        polygon_geojson: '1',
        polygon_threshold: String(threshold),
      }),
    );
    return hit ?? null;
  }

  async function addPlace() {
    const field = input('place-query');
    const query = field.value.trim();
    if (!query) return;
    addButton.disabled = true;
    placeStatus.classList.remove('bad');
    placeStatus.textContent = `Looking up “${query}”…`;
    try {
      // Coarse boundary first (fine for countries); refetch finer for smaller places.
      let hit = await search(query, polygonThreshold('country'));
      if (hit && polygonThreshold(hit.addresstype) !== polygonThreshold('country')) {
        await new Promise((r) => setTimeout(r, 1000)); // OpenStreetMap asks for ≤ 1 request/second
        hit = (await search(query, polygonThreshold(hit.addresstype))) ?? hit;
      }
      if (!hit) throw new Error(`Couldn't find “${query}”. Try adding the state or country, like “Albany, NY”.`);
      const place = placeFromNominatim(query, hit);
      const next = [...places.filter((p) => p.display !== place.display), place];
      await excludedPlacesItem.setValue(next);
      renderPlaces(next);
      field.value = '';
      placeStatus.textContent = `Added ${place.display}`;
    } catch (err) {
      placeStatus.textContent =
        err instanceof TypeError
          ? 'Couldn’t reach OpenStreetMap. Check your connection and try again.'
          : err instanceof Error
            ? err.message
            : String(err);
      placeStatus.classList.add('bad');
    } finally {
      addButton.disabled = false;
    }
  }

  addButton.addEventListener('click', addPlace);
  input('place-query').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void addPlace();
    }
  });
  placeList.addEventListener('click', async (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button.remove');
    if (!button) return;
    const index = Number(button.dataset.index);
    const removed = places[index];
    const next = places.filter((_, i) => i !== index);
    await excludedPlacesItem.setValue(next);
    renderPlaces(next);
    placeStatus.classList.remove('bad');
    placeStatus.textContent = removed ? `Removed ${removed.display}` : '';
    // The focused button is gone: land on its neighbour, or the add field when the list is empty.
    const buttons = placeList.querySelectorAll<HTMLButtonElement>('button.remove');
    (buttons[Math.min(index, buttons.length - 1)] ?? input('place-query')).focus();
  });

  async function onPlaceChange(direction: Direction) {
    const place = input(`${direction}-place`).value.trim();
    const el = resolvedEl(direction);
    if (!place) {
      renderGeo(geo);
      return;
    }
    el.textContent = 'Looking up…';
    el.classList.remove('bad');
    let value: number | null = null;
    try {
      value = await lookUp(place, direction);
    } catch {
      value = null;
    }
    if (value === null) {
      el.textContent = 'Not found. Try “City, ST” or a coordinate.';
      el.classList.add('bad');
      return;
    }
    geo = { ...geo, [direction]: { ...geo[direction], place, value } };
    await save();
  }

  function render(filters: Filters) {
    for (const field of FILTER_FIELDS) {
      const { enabled, min, max } = filters[field];
      input(`${field}-enabled`).checked = enabled;
      input(`${field}-min`).value = String(min);
      input(`${field}-max`).value = String(max);
      input(`${field}-min`).disabled = !enabled;
      input(`${field}-max`).disabled = !enabled;
    }
    input('hideUnknown').checked = filters.hideUnknown;
  }

  interface RangeProblem {
    field: FilterField;
    message: string;
  }

  /** Read the form; returns the first invalid range instead when there is one. */
  function read(): Filters | RangeProblem {
    const next = { hideUnknown: input('hideUnknown').checked } as Filters;
    for (const field of FILTER_FIELDS) {
      const enabled = input(`${field}-enabled`).checked;
      const min = input(`${field}-min`).valueAsNumber;
      const max = input(`${field}-max`).valueAsNumber;
      const { label } = FIELD_META[field];
      if (enabled) {
        const fail = (message: string) => ({ field, message: `${label}: ${message}` });
        if (Number.isNaN(min) || Number.isNaN(max)) return fail('enter both a minimum and a maximum.');
        if (min < 0 || max < 0) return fail('use 0 or more.');
        if (min > max) return fail('make the minimum no higher than the maximum.');
      }
      next[field] = {
        enabled,
        min: Number.isNaN(min) ? DEFAULT_FILTERS[field].min : min,
        max: Number.isNaN(max) ? DEFAULT_FILTERS[field].max : max,
      };
    }
    return next;
  }

  let statusTimer: number | undefined;
  function say(text: string) {
    statusEl.textContent = text;
    clearTimeout(statusTimer);
    if (text) statusTimer = window.setTimeout(() => (statusEl.textContent = ''), 2000);
  }

  async function save() {
    const next = read();
    const invalid = 'message' in next ? (next as RangeProblem) : null;
    errorEl.textContent = invalid?.message ?? '';
    for (const field of FILTER_FIELDS) {
      for (const end of ['min', 'max']) {
        const el = input(`${field}-${end}`);
        if (invalid?.field === field) el.setAttribute('aria-invalid', 'true');
        else el.removeAttribute('aria-invalid');
      }
    }
    if (invalid) return;
    const filters = next as Filters;
    const keywords = readKeywords();
    geo = { ...geo };
    for (const d of DIRECTIONS) geo[d] = { ...geo[d], enabled: input(`${d}-enabled`).checked };
    await Promise.all([filtersItem.setValue(filters), keywordsItem.setValue(keywords), geoItem.setValue(geo)]);
    render(filters);
    renderKeywords(keywords);
    renderGeo(geo);
    say('Saved');
  }

  form.addEventListener('change', (e) => {
    const name = (e.target as HTMLInputElement).name;
    if (name === 'place-query') return; // added with the Add button / Enter
    const place = DIRECTIONS.find((d) => name === `${d}-place`);
    void (place ? onPlaceChange(place) : save());
  });
  form.addEventListener('submit', (e) => e.preventDefault());

  // Reset asks twice, in place: a page-level confirm() dialog would feel foreign here.
  const resetButton = root.querySelector<HTMLButtonElement>('#reset')!;
  let disarm: number | undefined;
  const setArmed = (armed: boolean) => {
    resetButton.classList.toggle('armed', armed);
    resetButton.textContent = armed ? 'Confirm reset' : 'Reset all';
    clearTimeout(disarm);
    if (armed) disarm = window.setTimeout(() => setArmed(false), 4000);
  };
  resetButton.addEventListener('click', async () => {
    if (!resetButton.classList.contains('armed')) return setArmed(true);
    setArmed(false);
    render(DEFAULT_FILTERS);
    renderKeywords(DEFAULT_KEYWORDS);
    renderGeo(DEFAULT_GEO);
    renderPlaces(DEFAULT_EXCLUDED_PLACES);
    await excludedPlacesItem.setValue(DEFAULT_EXCLUDED_PLACES);
    await save();
    say('Back to defaults');
  });

  async function refresh() {
    const [filters, keywords, nextGeo, nextPlaces] = await Promise.all([
      filtersItem.getValue(),
      keywordsItem.getValue(),
      geoItem.getValue(),
      excludedPlacesItem.getValue(),
    ]);
    render(filters);
    renderKeywords(keywords);
    renderGeo(nextGeo);
    renderPlaces(nextPlaces);
    errorEl.textContent = '';
    setArmed(false);
  }

  return { element: root, refresh };
}
