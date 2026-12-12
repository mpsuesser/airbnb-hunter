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

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <header>
    <img src="${logo}" class="logo" alt="" />
    <div>
      <h1>Airbnb Hunter</h1>
      <p class="tagline">Only show homes that fit.</p>
    </div>
  </header>
  <form id="filters">
    ${FILTER_FIELDS.map((field) => {
      const { label, step } = FIELD_META[field];
      return `
        <fieldset class="range" data-field="${field}">
          <label class="toggle">
            <input type="checkbox" name="${field}-enabled" />
            <span>${label}</span>
          </label>
          <div class="bounds">
            <input type="number" name="${field}-min" min="0" step="${step}" aria-label="${label} minimum" />
            <span class="dash">to</span>
            <input type="number" name="${field}-max" min="0" step="${step}" aria-label="${label} maximum" />
          </div>
        </fieldset>`;
    }).join('')}
    <label class="toggle unknown">
      <input type="checkbox" name="hideUnknown" />
      <span>Hide listings that don't show these counts (e.g. hotels)</span>
    </label>
    <section class="keywords">
      <label class="field">
        <span>Prioritize listings mentioning</span>
        <textarea name="include" rows="2" spellcheck="false"></textarea>
      </label>
      <label class="field">
        <span>Hide listings mentioning</span>
        <textarea name="exclude" rows="2" spellcheck="false"></textarea>
      </label>
      <p class="hint">Comma-separated. Checks names and full descriptions across every results page.</p>
    </section>
    <section class="location">
      <h2>Location</h2>
      <div class="places">
        <span class="places-title">Nothing in</span>
        <ul class="place-list"></ul>
        <div class="add-place">
          <input type="text" name="place-query" spellcheck="false" placeholder="Add a place, e.g. Las Vegas, NV" />
          <button type="button" id="add-place">Add</button>
        </div>
        <span class="place-status" aria-live="polite"></span>
      </div>
      ${DIRECTIONS.map(
        (d) => `
        <div class="limit">
          <label class="toggle">
            <input type="checkbox" name="${d}-enabled" />
            <span>${DIRECTION_LABEL[d]}</span>
          </label>
          <input type="text" name="${d}-place" spellcheck="false" aria-label="${DIRECTION_LABEL[d]}" />
          <span class="resolved" data-for="${d}"></span>
        </div>`,
      ).join('')}
      <p class="hint">Type a place or a coordinate. Places are looked up on OpenStreetMap; a listing is out if it's inside the place's boundary or Airbnb labels it with the place.</p>
    </section>
    <p class="error" role="alert" hidden></p>
    <footer>
      <span class="status" aria-live="polite"></span>
      <button type="button" id="reset">Reset all to defaults</button>
    </footer>
  </form>
`;

const form = app.querySelector<HTMLFormElement>('#filters')!;
const errorEl = app.querySelector<HTMLParagraphElement>('.error')!;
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
const placeList = app.querySelector<HTMLUListElement>('.place-list')!;
const placeStatus = app.querySelector<HTMLSpanElement>('.place-status')!;
const addButton = app.querySelector<HTMLButtonElement>('#add-place')!;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function renderPlaces(next: ExcludedPlace[]) {
  places = next;
  placeList.innerHTML = next.length
    ? next
        .map(
          (p, i) => `
        <li>
          <span class="place-name">${esc(p.display)}</span>
          <span class="place-kind">${esc(p.kind)}${p.shape ? '' : ' · by label'}</span>
          <button type="button" class="remove" data-index="${i}" aria-label="Remove ${esc(p.display)}">×</button>
        </li>`,
        )
        .join('')
    : '<li class="none">Nowhere excluded</li>';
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
  if (!res.ok) throw new Error(`lookup failed (${res.status})`);
  const [hit] = (await res.json()) as NominatimResult[];
  return hit ?? null;
}

async function addPlace() {
  const field = input('place-query');
  const query = field.value.trim();
  if (!query) return;
  addButton.disabled = true;
  placeStatus.classList.remove('bad');
  placeStatus.textContent = `Looking up ${query}…`;
  try {
    // Coarse boundary first (fine for countries); refetch finer for smaller places.
    let hit = await nominatim(query, polygonThreshold('country'));
    if (hit && polygonThreshold(hit.addresstype) !== polygonThreshold('country')) {
      await new Promise((r) => setTimeout(r, 1000)); // OpenStreetMap asks for ≤ 1 request/second
      hit = (await nominatim(query, polygonThreshold(hit.addresstype))) ?? hit;
    }
    if (!hit) throw new Error(`couldn't find "${query}"`);
    const place = placeFromNominatim(query, hit);
    const next = [...places.filter((p) => p.display !== place.display), place];
    await excludedPlacesItem.setValue(next);
    renderPlaces(next);
    field.value = '';
    placeStatus.textContent = `Added ${place.display}`;
  } catch (err) {
    placeStatus.textContent = err instanceof Error ? err.message : String(err);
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
  const next = places.filter((_, i) => i !== Number(button.dataset.index));
  await excludedPlacesItem.setValue(next);
  renderPlaces(next);
  placeStatus.textContent = '';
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
    el.textContent = 'Not found';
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

/** Read the form; returns an error message instead when a range is invalid. */
function read(): Filters | string {
  const next = { hideUnknown: input('hideUnknown').checked } as Filters;
  for (const field of FILTER_FIELDS) {
    const enabled = input(`${field}-enabled`).checked;
    const min = input(`${field}-min`).valueAsNumber;
    const max = input(`${field}-max`).valueAsNumber;
    const { label } = FIELD_META[field];
    if (enabled) {
      if (Number.isNaN(min) || Number.isNaN(max)) return `${label}: enter both a minimum and a maximum.`;
      if (min < 0 || max < 0) return `${label}: counts can't be negative.`;
      if (min > max) return `${label}: the minimum is higher than the maximum.`;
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
  errorEl.hidden = typeof next !== 'string';
  if (typeof next === 'string') {
    errorEl.textContent = next;
    return;
  }
  const keywords = readKeywords();
  geo = { ...geo };
  for (const d of DIRECTIONS) geo[d] = { ...geo[d], enabled: input(`${d}-enabled`).checked };
  await Promise.all([filtersItem.setValue(next), keywordsItem.setValue(keywords), geoItem.setValue(geo)]);
  render(next);
  renderKeywords(keywords);
  renderGeo(geo);
  statusEl.textContent = 'Saved';
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => (statusEl.textContent = ''), 1200);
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
