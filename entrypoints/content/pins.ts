import { PIN_ATTR, PIN_EVENTS, type PinClick, type PinData, type PinsMessage } from '@/utils/pins';
import type { Pick } from '@/utils/ranking';

/** Google Maps pins Airbnb drew itself; `position` is "lat,lng", exactly as in the search data. */
export const MAP_MARKER = `gmp-advanced-marker[position]:not([${PIN_ATTR}])`;
/** Airbnb's own pin for a pick we draw ourselves, so the two don't stack. */
const REPLACED_ATTR = 'data-airbnb-hunter-replaced';

const position = ({ lat, lng }: { lat: number; lng: number }) => `${lat},${lng}`;

function pinFor({ listing }: Pick): PinData | null {
  if (!listing.coordinate || !listing.pinPrice) return null;
  const href = new URL(`/rooms/${listing.id}?${new URLSearchParams(listing.linkParams)}`, location.origin).href;
  return {
    id: listing.id,
    ...listing.coordinate,
    label: listing.pinPrice,
    title: `${listing.name || listing.title}, ${listing.pinPrice}`,
    href,
  };
}

/** Puts a price pin on Airbnb's map for each pick (see map.content.ts, which draws them). */
export function createMapPins(hooks: {
  /** A pin was clicked; `at` is its center on screen. */
  onSelect: (pick: Pick, at: { x: number; y: number }) => void;
  /** The picks that have pins now. */
  onShown: (picks: readonly Pick[]) => void;
}) {
  const byId = new Map<string, Pick>();
  let pins: PinData[] = [];
  let active = '';
  let sent = '';

  function send() {
    const message: PinsMessage = { pins, active };
    sent = JSON.stringify(message);
    document.dispatchEvent(new CustomEvent(PIN_EVENTS.pins, { detail: sent }));
  }

  document.addEventListener(PIN_EVENTS.click, (e) => {
    try {
      const { id, x, y } = JSON.parse((e as CustomEvent<string>).detail) as PinClick;
      const pick = byId.get(id);
      if (pick) hooks.onSelect(pick, { x, y });
    } catch {
      // A malformed message: ignore it.
    }
  });

  // The page script announces itself once it is listening (it may load after us).
  document.addEventListener(PIN_EVENTS.ready, send);

  /** Hide Airbnb's own pin where we draw one, and restore it where we no longer do. */
  function syncNative() {
    const drawn = new Set(pins.map(position));
    for (const marker of document.querySelectorAll(MAP_MARKER)) {
      marker.toggleAttribute(REPLACED_ATTR, drawn.has(marker.getAttribute('position') ?? ''));
    }
  }

  return {
    show(picks: readonly Pick[]) {
      pins = picks.map(pinFor).filter((p): p is PinData => p !== null);
      byId.clear();
      for (const pick of picks) byId.set(pick.listing.id, pick);
      hooks.onShown(picks.filter((pick) => pins.some((p) => p.id === pick.listing.id)));
      if (JSON.stringify({ pins, active }) !== sent) send();
      syncNative();
    },
    /** The listing whose preview is open, so its pin can stay dark (null when none). */
    setSelected(id: string | null) {
      document.dispatchEvent(new CustomEvent(PIN_EVENTS.selected, { detail: id ?? '' }));
    },
    setActive(id: string | null) {
      active = id ?? '';
      document.dispatchEvent(new CustomEvent(PIN_EVENTS.active, { detail: active }));
    },
    /** Airbnb re-renders its pins as the map moves; keep ours from doubling up. */
    syncNative,
    clear() {
      this.show([]);
    },
  };
}
