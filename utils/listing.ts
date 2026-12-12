export const FILTER_FIELDS = ['bedrooms', 'bathrooms', 'beds'] as const;
export type FilterField = (typeof FILTER_FIELDS)[number];

export interface RangeFilter {
  enabled: boolean;
  min: number;
  max: number;
}

export type Filters = Record<FilterField, RangeFilter> & {
  /** Treat a listing whose card doesn't show a count (e.g. hotels) as a non-match. */
  hideUnknown: boolean;
};

export type RoomCounts = Partial<Record<FilterField, number>>;

/** Every range off, so nothing is hidden until you choose a range. */
export const DEFAULT_FILTERS: Filters = {
  bedrooms: { enabled: false, min: 1, max: 2 },
  bathrooms: { enabled: false, min: 1, max: 2 },
  beds: { enabled: false, min: 1, max: 3 },
  hideUnknown: false,
};

const STUDIO = /^studio$/i;
const BEDROOMS = /^(\d+)\s+bedrooms?$/i;
const HALF_BATH = /\bhalf-bath$/i;
// "1 bath", "1.5 baths", "1 shared bath", "2 private baths"
const BATHS = /^(\d+(?:\.\d+)?)\s+(?:[a-z-]+\s+)*baths?$/i;
// "2 beds", "1 double bed", "4 single beds", "1 sofa bed"
const BEDS = /^(\d+)\s+(?:[a-z-]+\s+)*beds?$/i;

/**
 * Parse the room summary a listing card shows, e.g.
 * ["1 bedroom", "1 double bed", "1.5 baths"].
 */
export function parseRoomCounts(lines: readonly string[]): RoomCounts {
  const counts: RoomCounts = {};
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    let m: RegExpMatchArray | null;
    if (counts.bedrooms === undefined && STUDIO.test(line)) {
      counts.bedrooms = 0;
    } else if (counts.bedrooms === undefined && (m = line.match(BEDROOMS))) {
      counts.bedrooms = Number(m[1]);
    } else if (counts.bathrooms === undefined && HALF_BATH.test(line)) {
      counts.bathrooms = 0.5;
    } else if (counts.bathrooms === undefined && (m = line.match(BATHS))) {
      counts.bathrooms = Number(m[1]);
    } else if (counts.beds === undefined && (m = line.match(BEDS))) {
      counts.beds = Number(m[1]);
    }
  }
  return counts;
}

export function hasActiveFilters(filters: Filters): boolean {
  return FILTER_FIELDS.some((field) => filters[field].enabled);
}

export function matchesFilters(counts: RoomCounts, filters: Filters): boolean {
  return FILTER_FIELDS.every((field) => {
    const { enabled, min, max } = filters[field];
    if (!enabled) return true;
    const value = counts[field];
    if (value === undefined) return !filters.hideUnknown;
    return value >= min && value <= max;
  });
}
