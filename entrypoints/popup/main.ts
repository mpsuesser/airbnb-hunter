import './style.css';
import logo from '/icon/96.png';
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

const REMOVE_ICON =
  '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 4.5l7 7m0-7l-7 7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <header class="masthead">
    <img src="${logo}" class="logo" alt="" width="40" height="40" />
    <div>
      <h1>Hunter for Airbnb</h1>
      <p class="tagline">What are you actually looking for?</p>
    </div>
  </header>
  <form id="filters" novalidate>
    <section aria-labelledby="rooms-title">
      <h2 id="rooms-title">Rooms</h2>
      <div class="card">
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
      </div>
      <label class="check quiet">
        <input type="checkbox" name="hideUnknown" />
        <span>Also hide listings without room counts, like hotels</span>
      </label>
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
        <button type="button" id="add-place" class="primary">Add</button>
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

    <footer>
      <span class="status" role="status"></span>
      <button type="button" id="reset" class="quiet-danger">Reset all to defaults</button>
    </footer>
  </form>
`;

const form = app.querySelector<HTMLFormElement>('#filters')!;
const errorEl = app.querySelector<HTMLParagraphElement>('#range-error')!;
const statusEl = app.querySelector<HTMLSpanElement>('.status')!;

const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const textarea = (name: string) => form.elements.namedItem(name) as HTMLTextAreaElement;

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
const resolvedEl = (d: Direction) => app.querySelector<HTMLSpanElement>(`.resolved[data-for="${d}"]`)!;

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
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) return null;
  const [hit] = (await res.json()) as { lat: string; lon: string }[];
  if (!hit) return null;
  const value = Number(axisOf(direction) === 'lat' ? hit.lat : hit.lon);
  return Number.isFinite(value) ? value : null;
}

// --- "Nothing in" places ---

let places: ExcludedPlace[] = DEFAULT_EXCLUDED_PLACES;
const placeList = app.querySelector<HTMLUListElement>('.places')!;
const placeStatus = app.querySelector<HTMLParagraphElement>('.place-status')!;
const addButton = app.querySelector<HTMLButtonElement>('#add-place')!;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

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

async function nominatim(query: string, threshold: number): Promise<NominatimResult | null> {
  const params = new URLSearchParams({
    q: query,
    format: 'jsonv2',
    limit: '1',
    addressdetails: '1',
    'accept-language': 'en',
    polygon_geojson: '1',
    polygon_threshold: String(threshold),
  });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
  if (!res.ok) throw new Error(`OpenStreetMap didn't answer (error ${res.status}). Wait a moment and try again.`);
  const [hit] = (await res.json()) as NominatimResult[];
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
    let hit = await nominatim(query, polygonThreshold('country'));
    if (hit && polygonThreshold(hit.addresstype) !== polygonThreshold('country')) {
      await new Promise((r) => setTimeout(r, 1000)); // OpenStreetMap asks for ≤ 1 request/second
      hit = (await nominatim(query, polygonThreshold(hit.addresstype))) ?? hit;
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
      err instanceof TypeError ? 'Couldn’t reach OpenStreetMap. Check your connection and try again.' : err instanceof Error ? err.message : String(err);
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
  statusEl.textContent = 'Saved';
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => (statusEl.textContent = ''), 2000);
}

form.addEventListener('change', (e) => {
  const name = (e.target as HTMLInputElement).name;
  if (name === 'place-query') return; // added with the Add button / Enter
  const place = DIRECTIONS.find((d) => name === `${d}-place`);
  void (place ? onPlaceChange(place) : save());
});
form.addEventListener('submit', (e) => e.preventDefault());
app.querySelector('#reset')!.addEventListener('click', async () => {
  if (!confirm('Reset every filter, keyword and location setting to the defaults?')) return;
  render(DEFAULT_FILTERS);
  renderKeywords(DEFAULT_KEYWORDS);
  renderGeo(DEFAULT_GEO);
  renderPlaces(DEFAULT_EXCLUDED_PLACES);
  await excludedPlacesItem.setValue(DEFAULT_EXCLUDED_PLACES);
  await save();
});

const [initialFilters, initialKeywords, initialGeo, initialPlaces] = await Promise.all([
  filtersItem.getValue(),
  keywordsItem.getValue(),
  geoItem.getValue(),
  excludedPlacesItem.getValue(),
]);
render(initialFilters);
renderKeywords(initialKeywords);
renderGeo(initialGeo);
renderPlaces(initialPlaces);
