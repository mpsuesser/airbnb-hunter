import { describe, expect, test } from 'bun:test';
import { decodeListingId, htmlToText, parseListingDescription, parseSearchPage } from './airbnb';

const page = (state: unknown) =>
  `<html><body><script id="data-deferred-state-0" type="application/json">${JSON.stringify(state)}</script></body></html>`;

const result = {
  __typename: 'StaySearchResult',
  title: 'Loft in Lisbon',
  eyebrowLocation: 'Lisbon, Portugal',
  subtitle: 'Tagus River views and private balcony',
  avgRatingLocalized: '4.95 (422)',
  demandStayListing: {
    id: btoa('DemandStayListing:45908725'),
    location: { coordinate: { latitude: 38.7091, longitude: -9.132 } },
    description: { name: { localizedStringWithTranslationPreference: 'Luxury Loft in Alfama' } },
  },
  structuredContent: {
    primaryLine: [
      { type: 'BEDINFO', body: '1 bedroom' },
      { type: 'BEDINFO', body: '1 double bed' },
      { type: 'BATHROOMINFO', body: '2 baths' },
      { type: 'OTHER', body: 'Free cancellation' },
    ],
  },
  structuredDisplayPrice: { primaryLine: { accessibilityLabel: '$998 for 5 nights', discountedPrice: '$998', price: '$1,200' } },
  contextualPictures: [
    { picture: 'https://a0.muscache.com/im/pictures/x.jpeg' },
    { picture: 'https://a0.muscache.com/im/pictures/y.jpeg' },
    { caption: 'no picture' },
  ],
  listingParamOverrides: { checkin: '2027-01-21', checkout: '2027-01-26', adults: 2, children: 0 },
};

describe('parseSearchPage', () => {
  test('reads listings and page cursors from the deferred state', () => {
    const html = page({
      niobeClientData: [
        ['StaysSearch:{}', { data: { presentation: { staysSearch: { results: {
          searchResults: [result, { __typename: 'StaySearchResult' }],
          paginationInfo: { pageCursors: ['c0', 'c1', 'c2'] },
        } } } } }],
      ],
    });
    expect(parseSearchPage(html)).toEqual({
      pageCursors: ['c0', 'c1', 'c2'],
      listings: [
        {
          id: '45908725',
          name: 'Luxury Loft in Alfama',
          title: 'Loft in Lisbon',
          location: 'Lisbon, Portugal',
          coordinate: { lat: 38.7091, lng: -9.132 },
          subtitle: 'Tagus River views and private balcony',
          roomLines: ['1 bedroom', '1 double bed', '2 baths'],
          price: '$998 for 5 nights',
          pinPrice: '$998',
          priceParts: { original: '$1,200', current: '$998', qualifier: '' },
          rating: '4.95 (422)',
          photos: ['https://a0.muscache.com/im/pictures/x.jpeg', 'https://a0.muscache.com/im/pictures/y.jpeg'],
          linkParams: { check_in: '2027-01-21', check_out: '2027-01-26', adults: '2' },
        },
      ],
    });
  });

  test('returns null for pages without search results', () => {
    expect(parseSearchPage('<html></html>')).toBeNull();
    expect(parseSearchPage(page({ niobeClientData: [] }))).toBeNull();
  });
});

describe('parseListingDescription', () => {
  test('reads the long description as text', () => {
    const html = page({
      niobeClientData: [['StaysPdpSections:{}', { data: { node: { pdpPresentation: { descriptions: {
        longDescriptionHtml: { localizedStringWithTranslationPreference: 'Modern loft.<br /><b>The space</b><br />Vaulted &amp; bright' },
      } } } } }]],
    });
    expect(parseListingDescription(html)).toBe('Modern loft.\n The space \nVaulted & bright');
  });

  test('returns null when there is no description', () => {
    expect(parseListingDescription(page({}))).toBeNull();
  });
});

test('decodeListingId', () => {
  expect(decodeListingId('RGVtYW5kU3RheUxpc3Rpbmc6NDU5MDg3MjU=')).toBe('45908725');
  expect(decodeListingId('not base64!')).toBeNull();
});

test('htmlToText decodes entities', () => {
  expect(htmlToText('a&nbsp;&lt;b&gt; &quot;c&quot; &#39;d&#39;')).toBe('a <b> "c" \'d\'');
});
