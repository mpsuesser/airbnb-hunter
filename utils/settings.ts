import { storage } from '#imports';
import { DEFAULT_GEO, type GeoFilters } from './geo';
import { DEFAULT_EXCLUDED_PLACES, type ExcludedPlace } from './places';
import { DEFAULT_KEYWORDS, type Keywords } from './keywords';
import { DEFAULT_FILTERS, type Filters } from './listing';

export const filtersItem = storage.defineItem<Filters>('sync:filters', {
  fallback: DEFAULT_FILTERS,
  version: 1,
});

export const keywordsItem = storage.defineItem<Keywords>('sync:keywords', {
  fallback: DEFAULT_KEYWORDS,
  version: 1,
});

export const geoItem = storage.defineItem<GeoFilters>('sync:geo', {
  fallback: DEFAULT_GEO,
  version: 2,
  migrations: {
    // v1 had a hard-coded `excludeCanada` flag; Canada is now an entry in excludedPlacesItem.
    2: ({ excludeCanada: _, ...rest }: GeoFilters & { excludeCanada?: boolean }) => rest,
  },
});

/** Local, not sync: boundaries can be tens of KB, past sync storage's per-item quota. */
export const excludedPlacesItem = storage.defineItem<ExcludedPlace[]>('local:excludedPlaces', {
  fallback: DEFAULT_EXCLUDED_PLACES,
  version: 1,
});
