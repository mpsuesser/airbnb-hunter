import './style.css';
import logo from '/icon/96.png';
import { DEFAULT_FILTERS, FILTER_FIELDS, type FilterField, type Filters } from '@/utils/listing';
import { filtersItem } from '@/utils/settings';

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
    <p class="error" role="alert" hidden></p>
    <footer>
      <span class="status" aria-live="polite"></span>
      <button type="button" id="reset">Reset</button>
    </footer>
  </form>
`;

const form = app.querySelector<HTMLFormElement>('#filters')!;
const errorEl = app.querySelector<HTMLParagraphElement>('.error')!;
const statusEl = app.querySelector<HTMLSpanElement>('.status')!;

const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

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
  await filtersItem.setValue(next);
  render(next);
  statusEl.textContent = 'Saved';
  clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => (statusEl.textContent = ''), 1200);
}

form.addEventListener('change', save);
form.addEventListener('submit', (e) => e.preventDefault());
app.querySelector('#reset')!.addEventListener('click', async () => {
  render(DEFAULT_FILTERS);
  await save();
});

render(await filtersItem.getValue());
