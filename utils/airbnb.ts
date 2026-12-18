/**
 * Parsers for the JSON Airbnb server-renders into its pages
 * (`<script id="data-deferred-state-0">`). Pure functions: no DOM, no fetch.
 */

export interface SearchListing {
  id: string;
  /** Host-written listing name, e.g. "Luxury Loft in Alfama with Balcony". */
  name: string;
  /** e.g. "Apartment in Niagara Falls, Canada". */
  title: string;
  /** e.g. "Niagara Falls, Canada" (falls back to the title). */
  location: string;
  /** Approximate (Airbnb blurs it slightly). */
  coordinate: { lat: number; lng: number } | null;
  /** Airbnb's one-line summary, e.g. "Tagus River views and private balcony". */
  subtitle: string;
  /** e.g. ["1 bedroom", "1 double bed", "2 baths"]. */
  roomLines: string[];
  /** e.g. "$998 for 5 nights". */
  price: string;
  /** The short price a map pin shows, e.g. "$2,822". Empty when Airbnb gives none. */
  pinPrice: string;
  /** The price as Airbnb's preview card lays it out: "$3,513" struck through, "$2,961", "monthly". */
  priceParts: { original: string; current: string; qualifier: string };
  /** e.g. "4.95 (422)". */
  rating: string;
  /** Every photo Airbnb includes with the search result, in order (cover first). */
  photos: string[];
  /** Query params to keep the search's dates and guests on the listing link. */
  linkParams: Record<string, string>;
}

export interface SearchPage {
  listings: SearchListing[];
  pageCursors: string[];
}

export function extractDeferredState(html: string): unknown {
  const m = html.match(/<script id="data-deferred-state-0"[^>]*>([\s\S]*?)<\/script>/);
  if (!m?.[1]) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

/** Depth-first search for the first value stored under `key`. */
function findKey(root: unknown, key: string): unknown {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
    } else if (node && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (key in obj) return obj[key];
      for (const value of Object.values(obj).reverse()) stack.push(value);
    }
  }
  return undefined;
}

type Json = Record<string, any>;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** "RGVtYW5kU3RheUxpc3Rpbmc6NDU5MDg3MjU=" → "45908725" */
export function decodeListingId(globalId: string): string | null {
  try {
    return atob(globalId).match(/:(\d+)$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

function parseListing(result: Json): SearchListing | null {
  const id = decodeListingId(str(result.demandStayListing?.id));
  if (!id) return null;

  const priceLine = result.structuredDisplayPrice?.primaryLine ?? {};
  const overrides: Json = result.listingParamOverrides ?? {};
  const linkParams: Record<string, string> = {};
  for (const [param, key] of [
    ['check_in', 'checkin'],
    ['check_out', 'checkout'],
    ['adults', 'adults'],
    ['children', 'children'],
  ] as const) {
    const value = overrides[key];
    if (value !== null && value !== undefined && value !== 0) linkParams[param] = String(value);
  }

  const coord = result.demandStayListing?.location?.coordinate;
  const lat = Number(coord?.latitude);
  const lng = Number(coord?.longitude);

  return {
    id,
    name:
      str(result.demandStayListing?.description?.name?.localizedStringWithTranslationPreference) ||
      str(result.nameLocalized?.localizedStringWithTranslationPreference),
    title: str(result.title),
    location: str(result.eyebrowLocation) || str(result.title),
    coordinate: coord && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null,
    subtitle: str(result.subtitle),
    roomLines: ((result.structuredContent?.primaryLine ?? []) as Json[])
      .filter((line) => line.type === 'BEDINFO' || line.type === 'BATHROOMINFO')
      .map((line) => str(line.body)),
    price: str(priceLine.accessibilityLabel) || str(priceLine.price) || str(priceLine.discountedPrice),
    pinPrice:
      str(priceLine.discountedPrice) ||
      str(priceLine.price) ||
      (str(priceLine.accessibilityLabel).match(/[$€£¥]\s?[\d,.]+/)?.[0] ?? ''),
    priceParts: {
      original: str(priceLine.originalPrice) || (priceLine.discountedPrice ? str(priceLine.price) : ''),
      current: str(priceLine.discountedPrice) || str(priceLine.price),
      qualifier: str(priceLine.qualifier),
    },
    rating: str(result.avgRatingLocalized),
    photos: ((result.contextualPictures ?? []) as Json[]).map((p) => str(p?.picture)).filter(Boolean),
    linkParams,
  };
}

export function parseSearchPage(html: string): SearchPage | null {
  const staysSearch = findKey(extractDeferredState(html), 'staysSearch') as Json | undefined;
  const results: Json | undefined = staysSearch?.results;
  if (!results) return null;
  return {
    listings: ((results.searchResults ?? []) as Json[])
      .map(parseListing)
      .filter((l): l is SearchListing => l !== null),
    pageCursors: ((results.paginationInfo?.pageCursors ?? []) as unknown[]).filter(
      (c): c is string => typeof c === 'string',
    ),
  };
}

export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/** The full listing description from a /rooms/<id> page, as plain text. */
export function parseListingDescription(html: string): string | null {
  const description = findKey(extractDeferredState(html), 'longDescriptionHtml') as Json | undefined;
  const text =
    str(description?.localizedStringWithTranslationPreference) || str(description?.localizedString);
  return text ? htmlToText(text) : null;
}
