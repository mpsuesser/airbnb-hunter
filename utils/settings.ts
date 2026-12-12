import { storage } from '#imports';
import { DEFAULT_FILTERS, type Filters } from './listing';

export const filtersItem = storage.defineItem<Filters>('sync:filters', {
  fallback: DEFAULT_FILTERS,
  version: 1,
});
