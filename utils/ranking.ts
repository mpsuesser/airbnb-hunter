import type { SearchListing } from './airbnb';
import { withinLimits, type GeoFilters } from './geo';
import { keywordMatcher, type Keywords } from './keywords';
import { matchesFilters, parseRoomCounts, type Filters } from './listing';
import { placeMatcher, type ExcludedPlace } from './places';

export interface HuntEntry {
  listing: SearchListing;
  /** 1-based search results page the listing was found on. */
  page: number;
  /** Position across all pages, for a stable tie-break. */
  position: number;
}

export interface Settings {
  filters: Filters;
  keywords: Keywords;
  geo: GeoFilters;
  places: ExcludedPlace[];
}

export interface Verdict {
  passesRooms: boolean;
  passesGeo: boolean;
  /** Exclude keywords found. Non-empty means hidden. */
  excluded: string[];
  /** Include keywords found. */
  matched: string[];
}

export interface Pick extends HuntEntry {
  matched: string[];
}

export function listingText(listing: SearchListing, description: string | null | undefined): string {
  return [listing.name, listing.title, listing.subtitle, description ?? ''].join('\n');
}

export function makeJudge({ filters, keywords, geo, places }: Settings) {
  const findIncluded = keywordMatcher(keywords.include);
  const findExcluded = keywordMatcher(keywords.exclude);
  const findPlace = placeMatcher(places);
  const judge = {
    rooms: (roomLines: readonly string[]) => matchesFilters(parseRoomCounts(roomLines), filters),
    text: (text: string) => ({ excluded: findExcluded(text), matched: findIncluded(text) }),
    /** Excluded places by label or boundary, limits by coordinate. Unknown coordinates pass. */
    geo(listing: { location: string; title: string; coordinate: SearchListing['coordinate'] }): boolean {
      if (findPlace({ labels: [listing.location, listing.title], coordinate: listing.coordinate })) return false;
      return listing.coordinate ? withinLimits(listing.coordinate, geo) : true;
    },
    /** For a card on the page before its coordinates are known: does any text on it name an excluded place? */
    labelsExcluded: (labels: string[]) => findPlace({ labels, coordinate: null }) !== null,
    listing(listing: SearchListing, description: string | null | undefined): Verdict {
      return {
        passesRooms: judge.rooms(listing.roomLines),
        passesGeo: judge.geo(listing),
        ...judge.text(listingText(listing, description)),
      };
    },
  };
  return judge;
}

/**
 * Listings that pass the room and location filters, mention no exclude
 * keyword and at least one include keyword: most keywords first, then search order.
 */
export function rankPicks(
  entries: Iterable<HuntEntry>,
  descriptions: ReadonlyMap<string, string | null>,
  settings: Settings,
): Pick[] {
  const judge = makeJudge(settings);
  const picks: Pick[] = [];
  for (const entry of entries) {
    const v = judge.listing(entry.listing, descriptions.get(entry.listing.id));
    if (v.passesRooms && v.passesGeo && v.excluded.length === 0 && v.matched.length > 0) {
      picks.push({ ...entry, matched: v.matched });
    }
  }
  return picks.sort((a, b) => b.matched.length - a.matched.length || a.position - b.position);
}
