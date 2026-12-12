export const DIRECTIONS = ['south', 'north', 'west', 'east'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export interface GeoLimit {
  enabled: boolean;
  /** What the user typed, e.g. "Richmond, VA". */
  place: string;
  /** Latitude for south/north limits, longitude for west/east limits. */
  value: number;
}

export type GeoFilters = Record<Direction, GeoLimit>;

export interface Coordinate {
  lat: number;
  lng: number;
}

/** Every limit off. The places show what to type; Richmond and Quincy are the README's examples. */
export const DEFAULT_GEO: GeoFilters = {
  south: { enabled: false, place: 'Richmond, VA', value: 37.5407 },
  north: { enabled: false, place: 'Rome, NY', value: 43.2128 },
  west: { enabled: false, place: 'Pittsburgh, PA', value: -79.9959 },
  east: { enabled: false, place: 'Quincy, MA', value: -71.0023 },
};

export const axisOf = (direction: Direction): 'lat' | 'lng' =>
  direction === 'south' || direction === 'north' ? 'lat' : 'lng';

export function hasGeoLimits(geo: GeoFilters): boolean {
  return DIRECTIONS.some((d) => geo[d].enabled);
}

/** True when the coordinate is inside every enabled limit (inclusive). */
export function withinLimits(c: Coordinate, geo: GeoFilters): boolean {
  if (geo.south.enabled && c.lat < geo.south.value) return false;
  if (geo.north.enabled && c.lat > geo.north.value) return false;
  if (geo.west.enabled && c.lng < geo.west.value) return false;
  if (geo.east.enabled && c.lng > geo.east.value) return false;
  return true;
}

/** "37.54", "-77.4", "37.54°N", "80 W" → signed degrees, or null when it isn't a coordinate. */
export function parseDegrees(text: string): number | null {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const hemisphere = m[2]?.toUpperCase();
  return hemisphere === 'S' || hemisphere === 'W' ? -Math.abs(n) : n;
}

export function formatDegrees(value: number, direction: Direction): string {
  const axis = axisOf(direction);
  const hemisphere = axis === 'lat' ? (value < 0 ? 'S' : 'N') : value < 0 ? 'W' : 'E';
  return `${Math.abs(value).toFixed(2)}°${hemisphere}`;
}
