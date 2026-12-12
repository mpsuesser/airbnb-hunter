import type { Coordinate } from './geo';

/** GeoJSON Polygon / MultiPolygon coordinates: [lng, lat] positions. */
type Ring = [number, number][];
export type Shape = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };

export interface ExcludedPlace {
  /** What the user typed, e.g. "Las Vegas, NV". */
  query: string;
  /** What it resolved to, for display, e.g. "Las Vegas, Nevada". */
  display: string;
  /** country / state / city / county / … (OpenStreetMap's address type). */
  kind: string;
  /**
   * How Airbnb's location labels end for listings in this place, e.g.
   * "Las Vegas, Nevada" or "Mexico". Catches listings the boundary misses
   * (Airbnb uses postal cities: the Strip is "Las Vegas" but outside the city).
   */
  labels: string[];
  /** [south, north, west, east], or null for a label-only place. */
  bbox: [number, number, number, number] | null;
  shape: Shape | null;
}

/** Countries and states/provinces: their labels follow a comma ("…, Mexico"). */
const isRegion = (place: Pick<ExcludedPlace, 'kind'>) => place.kind === 'country' || place.kind === 'state';

export const CANADA: ExcludedPlace = {
  query: 'Canada',
  display: 'Canada',
  kind: 'country',
  labels: ['Canada'],
  bbox: null,
  shape: null,
};

export const DEFAULT_EXCLUDED_PLACES: ExcludedPlace[] = [CANADA];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Ray casting over every ring (even-odd), so holes work. */
function inRings(rings: Ring[], { lat, lng }: Coordinate): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export function inShape(shape: Shape, point: Coordinate): boolean {
  return shape.type === 'Polygon'
    ? inRings(shape.coordinates, point)
    : shape.coordinates.some((polygon) => inRings(polygon, point));
}

export interface PlaceSubject {
  /** Airbnb location labels, e.g. "Niagara Falls, Canada" or "Home in Albany, New York". */
  labels: string[];
  coordinate: Coordinate | null;
}

/** Compile places into one test: is this listing in any of them? Returns the place's display name. */
export function placeMatcher(places: readonly ExcludedPlace[]) {
  const compiled = places.map((place) => ({
    place,
    label: place.labels.length
      ? new RegExp(
          `${isRegion(place) ? '(?:^|,)' : '(?:^|[\\s,])'}\\s*(?:${place.labels.map(escape).join('|')})\\s*$`,
          'i',
        )
      : null,
  }));

  return (subject: PlaceSubject): string | null => {
    // A label that names a region ("…, New York") tells us the country, so a
    // country's (coarse, simplified) boundary is only consulted when it doesn't.
    const hasRegion = subject.labels.some((l) => l.includes(','));
    for (const { place, label } of compiled) {
      if (label && subject.labels.some((l) => label.test(l.trim()))) return place.display;
      const c = subject.coordinate;
      if (!c || !place.shape || !place.bbox) continue;
      if (place.kind === 'country' && hasRegion) continue;
      const [s, n, w, e] = place.bbox;
      if (c.lat >= s && c.lat <= n && c.lng >= w && c.lng <= e && inShape(place.shape, c)) return place.display;
    }
    return null;
  };
}

/** The subset of an OpenStreetMap Nominatim (jsonv2, addressdetails) result we use. */
export interface NominatimResult {
  name: string;
  addresstype: string;
  boundingbox: [string, string, string, string];
  address?: { state?: string; country?: string; country_code?: string };
  geojson?: { type: string; coordinates: unknown };
}

/** Simplification tolerance (degrees) for the boundary, by place size. */
export function polygonThreshold(kind: string): number {
  if (kind === 'country') return 0.02;
  if (kind === 'state') return 0.01;
  return 0.001;
}

export function placeFromNominatim(query: string, r: NominatimResult): ExcludedPlace {
  const name = r.name.replace(/^(?:City|Town|Village|Borough|Township) of\s+/i, '');
  const kind = r.addresstype;
  const { state, country, country_code } = r.address ?? {};
  // Airbnb shows US listings as "City, State" and others as "City, Country".
  const region = country_code === 'us' ? state : country;
  const label = kind === 'country' || kind === 'state' || !region ? name : `${name}, ${region}`;

  const [s, n, w, e] = r.boundingbox.map(Number) as [number, number, number, number];
  const shapeOk = r.geojson && (r.geojson.type === 'Polygon' || r.geojson.type === 'MultiPolygon');
  return {
    query,
    display: label,
    kind,
    labels: [label],
    bbox: shapeOk ? [s, n, w, e] : null,
    shape: shapeOk ? (r.geojson as Shape) : null,
  };
}
