import { describe, expect, test } from 'bun:test';
import { SAMPLE_FILTERS } from './samples';
import { matchesFilters, parseRoomCounts } from './listing';

describe('parseRoomCounts', () => {
  test('reads a typical card summary', () => {
    expect(parseRoomCounts(['1 bedroom', '1 double bed', '2 baths'])).toEqual({
      bedrooms: 1,
      beds: 1,
      bathrooms: 2,
    });
  });

  test('handles plurals, bed types and fractional baths', () => {
    expect(parseRoomCounts(['2 bedrooms', '4 single beds', '1.5 baths'])).toEqual({
      bedrooms: 2,
      beds: 4,
      bathrooms: 1.5,
    });
  });

  test('treats a studio as zero bedrooms', () => {
    expect(parseRoomCounts(['Studio', '1 queen bed', '1 bath']).bedrooms).toBe(0);
  });

  test('handles shared, private and half baths', () => {
    expect(parseRoomCounts(['1 shared bath']).bathrooms).toBe(1);
    expect(parseRoomCounts(['2 private baths']).bathrooms).toBe(2);
    expect(parseRoomCounts(['Half-bath']).bathrooms).toBe(0.5);
    expect(parseRoomCounts(['Shared half-bath']).bathrooms).toBe(0.5);
  });

  test('normalizes whitespace and ignores unrelated lines', () => {
    expect(
      parseRoomCounts(['Tagus River views', '1 bedroom', ',', ' · ', '2 beds', 'Jan 21 – 26']),
    ).toEqual({ bedrooms: 1, beds: 2 });
  });

  test('does not read "bedroom" as beds', () => {
    expect(parseRoomCounts(['3 bedrooms']).beds).toBeUndefined();
  });
});

describe('matchesFilters', () => {
  const f = SAMPLE_FILTERS;

  test('accepts counts inside every range (inclusive)', () => {
    expect(matchesFilters({ bedrooms: 2, bathrooms: 1.5, beds: 3 }, f)).toBe(true);
    expect(matchesFilters({ bedrooms: 1, bathrooms: 1, beds: 1 }, f)).toBe(true);
  });

  test('rejects counts outside a range', () => {
    expect(matchesFilters({ bedrooms: 3, bathrooms: 1, beds: 2 }, f)).toBe(false);
    expect(matchesFilters({ bedrooms: 1, bathrooms: 2.5, beds: 2 }, f)).toBe(false);
    expect(matchesFilters({ bedrooms: 1, bathrooms: 1, beds: 4 }, f)).toBe(false);
    expect(matchesFilters({ bedrooms: 0, bathrooms: 1, beds: 1 }, f)).toBe(false);
  });

  test('unknown counts follow hideUnknown', () => {
    expect(matchesFilters({}, f)).toBe(false);
    expect(matchesFilters({}, { ...f, hideUnknown: false })).toBe(true);
  });

  test('disabled filters are ignored', () => {
    const noBeds = { ...f, beds: { ...f.beds, enabled: false } };
    expect(matchesFilters({ bedrooms: 1, bathrooms: 1, beds: 9 }, noBeds)).toBe(true);
    expect(matchesFilters({ bedrooms: 1, bathrooms: 1 }, noBeds)).toBe(true);
  });
});
