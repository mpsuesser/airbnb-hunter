import type { GeoFilters } from './geo';
import type { Keywords } from './keywords';
import type { Filters } from './listing';
import { CANADA, type ExcludedPlace } from './places';

/**
 * A filled-in set of settings for the tests: a box from Richmond to Quincy,
 * small homes, a few words, and Canada ruled out. The shipped defaults are all
 * off, so the extension hides nothing until you choose what to hide.
 */
export const SAMPLE_FILTERS: Filters = {
  bedrooms: { enabled: true, min: 1, max: 2 },
  bathrooms: { enabled: true, min: 1, max: 2 },
  beds: { enabled: true, min: 1, max: 3 },
  hideUnknown: true,
};

export const SAMPLE_KEYWORDS: Keywords = {
  include: ['loft', 'vaulted', 'concrete', 'ceiling', 'duplex'],
  exclude: ['hardwood', 'guest suite', 'guesthouse'],
};

export const SAMPLE_GEO: GeoFilters = {
  south: { enabled: true, place: 'Richmond, VA', value: 37.5407 },
  north: { enabled: true, place: 'Rome, NY', value: 43.2128 },
  west: { enabled: true, place: 'Pittsburgh, PA', value: -79.9959 },
  east: { enabled: true, place: 'Quincy, MA', value: -71.0023 },
};

export const SAMPLE_EXCLUDED_PLACES: ExcludedPlace[] = [CANADA];
