import { PIN_ATTR, PIN_EVENTS, type PinClick, type PinData, type PinsMessage } from '@/utils/pins';

/**
 * Runs in the page's own JavaScript world, because Airbnb's Google map can't be reached from the
 * extension's isolated world. Adds a price pin to that map for each pick, styled like Airbnb's.
 * The pin turns dark when you hover its card, as Airbnb's own pins do. Clicking one tells the
 * content script, which shows the listing's preview.
 */

const NATIVE_MARKER = `gmp-advanced-marker:not([${PIN_ATTR}])`;
const FONT = 'var(--typography-font-family-cereal-font-family, system-ui, sans-serif)';
const SHADOW =
  'var(--elevation-tertiary-box-shadow, 0 0 0 transparent), 0 2px 4px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.08)';
// Airbnb's own pins sit at z-index 2020 and up. Ours stay below them, so hovering one of Airbnb's
// pins never lands on ours; ours only rise above when their card is hovered.
const Z = 100;
const Z_ACTIVE = 10_000;
const VIEWED_KEY = 'airbnb-hunter:viewed';

/** The bits of the Google Maps API we touch. */
interface MarkerElement extends HTMLElement {
  map: unknown;
  position: unknown;
  title: string;
  zIndex: number;
  gmpClickable: boolean;
}
type MarkerCtor = new (options: Record<string, unknown>) => MarkerElement;

interface Placed {
  data: PinData;
  marker: MarkerElement;
  pill: HTMLElement;
  hover: boolean;
}

export default defineContentScript({
  matches: ['*://*.airbnb.com/*'],
  world: 'MAIN',
  main() {
    const placed = new Map<string, Placed>();
    let wanted: PinData[] = [];
    let active = '';
    let retries = 0;
    let retryTimer: number | undefined;
    let lastOpen = 0;
    let selected = '';
    /** Listings whose preview was opened, shown gray like Airbnb's viewed pins. */
    const viewed = new Set<string>(
      (() => {
        try {
          return JSON.parse(sessionStorage.getItem(VIEWED_KEY) ?? '[]') as string[];
        } catch {
          return [];
        }
      })(),
    );

    const maps = () => (window as any).google?.maps;

    async function markerCtor(): Promise<MarkerCtor | null> {
      try {
        const lib = maps()?.marker ?? (await maps()?.importLibrary?.('marker'));
        return lib?.AdvancedMarkerElement ?? null;
      } catch {
        return null;
      }
    }

    /** The map Airbnb's own pins sit on (or, failing that, the one ours already sit on). */
    function findMap(): unknown {
      const native = document.querySelector<MarkerElement>(NATIVE_MARKER);
      return native?.map ?? placed.values().next().value?.marker.map ?? null;
    }

    function paint(p: Placed) {
      const lit = active === p.data.id || selected === p.data.id;
      p.pill.style.background = lit
        ? '#222222'
        : viewed.has(p.data.id)
          ? '#ebebeb'
          : 'var(--palette-bg-primary, #fff)';
      p.pill.style.color = lit ? '#fff' : 'var(--palette-text-primary, #222)';
      p.pill.style.transform = lit || p.hover ? 'scale(1.077)' : 'scale(1)';
      p.marker.zIndex = lit ? Z_ACTIVE : Z;
    }

    /** Tell the content script a pin was clicked; it shows the listing's preview on the map. */
    function select(p: Placed, outer: HTMLElement) {
      // A click can arrive as both `gmp-click` and `click`; handle it once.
      if (Date.now() - lastOpen < 400) return;
      lastOpen = Date.now();
      selected = p.data.id;
      viewed.add(p.data.id);
      try {
        sessionStorage.setItem(VIEWED_KEY, JSON.stringify([...viewed]));
      } catch {
        // Private mode or full storage: the pin just won't stay gray after a reload.
      }
      placed.forEach(paint);
      // The pin is dark from this click on; the card then fades in over it, as on Airbnb's own pins.
      const rect = p.pill.getBoundingClientRect();
      const detail: PinClick = { id: p.data.id, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      document.dispatchEvent(new CustomEvent(PIN_EVENTS.click, { detail: JSON.stringify(detail) }));
    }

    function build(Marker: MarkerCtor, map: unknown, data: PinData): Placed {
      const pill = document.createElement('div');
      pill.textContent = data.label;
      pill.style.cssText = `
        display:flex; align-items:center; height:28px; padding:0 8px; border-radius:28px;
        white-space:nowrap; cursor:pointer; font:700 14px/18px ${FONT}; box-shadow:${SHADOW};
        transform-origin:50% 50%;
        transition: background-color 200ms ease, color 200ms ease, transform 200ms ease;`;
      // Markers sit with their bottom edge on the point; Airbnb centers its pills on it.
      const outer = document.createElement('div');
      outer.style.transform = 'translateY(50%)';
      outer.append(pill);

      const marker = new Marker({
        map,
        position: { lat: data.lat, lng: data.lng },
        content: outer,
        gmpClickable: true,
        zIndex: Z,
      });
      marker.setAttribute(PIN_ATTR, '');
      // aria-label, not `title`: Airbnb's own pins have no hover tooltip.
      marker.setAttribute('aria-label', data.title);
      const p: Placed = { data, marker, pill, hover: false };
      marker.addEventListener('gmp-click', () => select(p, outer));
      outer.addEventListener('click', () => select(p, outer));
      outer.addEventListener('mouseenter', () => ((p.hover = true), paint(p)));
      outer.addEventListener('mouseleave', () => ((p.hover = false), paint(p)));
      paint(p);
      return p;
    }

    async function sync() {
      const wantedIds = new Set(wanted.map((d) => d.id));
      for (const [id, p] of placed) {
        if (wantedIds.has(id)) continue;
        p.marker.map = null;
        placed.delete(id);
      }
      if (wanted.length === 0) return;

      const Marker = await markerCtor();
      const map = findMap();
      if (!Marker || !map) {
        // Airbnb's map is still loading; try again for a while, then give up quietly.
        if (retries++ < 30) {
          window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(sync, 1000);
        } else console.warn('Hunter for Airbnb: couldn’t reach the map, so picks have no pins.');
        return;
      }
      retries = 0;

      for (const data of wanted) {
        const p = placed.get(data.id);
        if (!p) {
          placed.set(data.id, build(Marker, map, data));
          continue;
        }
        if (p.marker.map !== map) p.marker.map = map; // Airbnb rebuilt the map.
        if (p.data.lat !== data.lat || p.data.lng !== data.lng) p.marker.position = { lat: data.lat, lng: data.lng };
        if (p.data.label !== data.label) p.pill.textContent = data.label;
        if (p.data.title !== data.title) p.marker.setAttribute('aria-label', data.title);
        p.data = data;
      }
    }

    document.addEventListener(PIN_EVENTS.pins, (e) => {
      try {
        const message = JSON.parse((e as CustomEvent<string>).detail) as PinsMessage;
        wanted = message.pins;
        active = message.active;
        retries = 0;
        void sync().then(() => placed.forEach(paint));
      } catch {
        // A malformed message: ignore it.
      }
    });
    document.addEventListener(PIN_EVENTS.active, (e) => {
      active = String((e as CustomEvent<string>).detail ?? '');
      placed.forEach(paint);
    });

    document.addEventListener(PIN_EVENTS.selected, (e) => {
      selected = String((e as CustomEvent<string>).detail ?? '');
      placed.forEach(paint);
    });

    // Airbnb rebuilds its map when the search changes; re-seat our pins on the new one.
    let debounce: number | undefined;
    new MutationObserver(() => {
      if (wanted.length === 0) return;
      window.clearTimeout(debounce);
      debounce = window.setTimeout(sync, 500);
    }).observe(document.body, { childList: true, subtree: true });

    document.dispatchEvent(new CustomEvent(PIN_EVENTS.ready));
  },
});
