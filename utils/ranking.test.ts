import { expect, test } from 'bun:test';
import type { SearchListing } from './airbnb';
import { DEFAULT_GEO } from './geo';
import { DEFAULT_KEYWORDS } from './keywords';
import { DEFAULT_EXCLUDED_PLACES } from './places';
import { DEFAULT_FILTERS } from './listing';
import { rankPicks, type HuntEntry } from './ranking';

const listing = (id: string, over: Partial<SearchListing> = {}): SearchListing => ({
  id,
  name: '',
  title: 'Apartment in Brooklyn',
  location: 'Brooklyn, New York',
  coordinate: { lat: 40.68, lng: -73.94 },
  subtitle: '',
  roomLines: ['1 bedroom', '1 bed', '1 bath'],
  price: '',
  rating: '',
  photo: null,
  linkParams: {},
  ...over,
});

const entries: HuntEntry[] = [
  { listing: listing('a', { name: 'Sunny loft' }), page: 1, position: 0 },
  { listing: listing('b'), page: 3, position: 40 },
  { listing: listing('c', { name: 'Big loft', roomLines: ['4 bedrooms', '4 beds', '2 baths'] }), page: 2, position: 20 },
  { listing: listing('d', { name: 'Loft guest suite' }), page: 2, position: 21 },
  { listing: listing('e'), page: 9, position: 150 },
  { listing: listing('f', { name: 'Vaulted duplex loft', title: 'Home in Niagara Falls, Canada', location: 'Niagara Falls, Canada', coordinate: { lat: 43.1, lng: -79.07 } }), page: 4, position: 60 },
  { listing: listing('g', { name: 'Vaulted duplex loft', coordinate: { lat: 36.85, lng: -75.98 } }), page: 4, position: 61 },
];

const settings = { filters: DEFAULT_FILTERS, keywords: DEFAULT_KEYWORDS, geo: DEFAULT_GEO, places: DEFAULT_EXCLUDED_PLACES };

test('ranks by keyword count, drops excluded, oversized, out-of-area and non-matching listings', () => {
  const descriptions = new Map<string, string | null>([
    ['b', 'Duplex with vaulted ceilings and polished concrete floors.'],
    ['e', 'Cozy room with hardwood floors and a loft bed.'],
  ]);
  const picks = rankPicks(entries, descriptions, settings);
  expect(picks.map((p) => [p.listing.id, p.page, p.matched])).toEqual([
    ['b', 3, ['vaulted', 'concrete', 'ceiling', 'duplex']],
    ['a', 1, ['loft']],
  ]);
});
