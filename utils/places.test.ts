import { describe, expect, test } from 'bun:test';
import { CANADA, inShape, placeFromNominatim, placeMatcher, type ExcludedPlace, type Shape } from './places';

const square = (w: number, s: number, e: number, n: number): [number, number][] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s],
];

describe('inShape', () => {
  const donut: Shape = { type: 'Polygon', coordinates: [square(0, 0, 10, 10), square(4, 4, 6, 6)] };

  test('handles polygons with holes', () => {
    expect(inShape(donut, { lng: 2, lat: 2 })).toBe(true);
    expect(inShape(donut, { lng: 5, lat: 5 })).toBe(false);
    expect(inShape(donut, { lng: 11, lat: 5 })).toBe(false);
  });

  test('handles multipolygons', () => {
    const two: Shape = { type: 'MultiPolygon', coordinates: [[square(0, 0, 1, 1)], [square(5, 5, 6, 6)]] };
    expect(inShape(two, { lng: 5.5, lat: 5.5 })).toBe(true);
    expect(inShape(two, { lng: 3, lat: 3 })).toBe(false);
  });
});

const albany = placeFromNominatim('Albany, NY', {
  name: 'City of Albany',
  addresstype: 'city',
  boundingbox: ['42.61', '42.72', '-73.90', '-73.72'],
  address: { state: 'New York', country: 'United States', country_code: 'us' },
  geojson: { type: 'Polygon', coordinates: [square(-73.9, 42.61, -73.72, 42.72)] },
});

const mexico = placeFromNominatim('Mexico', {
  name: 'Mexico',
  addresstype: 'country',
  boundingbox: ['14.38', '32.72', '-118.6', '-86.49'],
  address: { country: 'Mexico', country_code: 'mx' },
  geojson: { type: 'Polygon', coordinates: [square(-118.6, 14.38, -86.49, 32.72)] },
});

describe('placeFromNominatim', () => {
  test('builds the label Airbnb would show', () => {
    expect(albany.display).toBe('Albany, New York');
    expect(albany.labels).toEqual(['Albany, New York']);
    expect(albany.bbox).toEqual([42.61, 42.72, -73.9, -73.72]);
    expect(mexico.labels).toEqual(['Mexico']);
  });

  test('keeps no shape for point results', () => {
    const point: ExcludedPlace = placeFromNominatim('x', {
      name: 'Somewhere',
      addresstype: 'hamlet',
      boundingbox: ['1', '2', '3', '4'],
      address: { state: 'Vermont', country_code: 'us' },
      geojson: { type: 'Point', coordinates: [3.5, 1.5] },
    });
    expect(point.shape).toBeNull();
    expect(point.labels).toEqual(['Somewhere, Vermont']);
  });
});

describe('placeMatcher', () => {
  const find = placeMatcher([CANADA, albany, mexico]);

  test('matches by Airbnb label', () => {
    expect(find({ labels: ['Home in Niagara Falls, Canada'], coordinate: null })).toBe('Canada');
    expect(find({ labels: ['Apartment in Albany, New York'], coordinate: null })).toBe('Albany, New York');
    expect(find({ labels: ['Villa in Tulum, Mexico'], coordinate: null })).toBe('Mexico');
  });

  test('does not match look-alike labels', () => {
    expect(find({ labels: ['Home in Niagara Falls, New York'], coordinate: null })).toBeNull();
    expect(find({ labels: ['Canada Lake, New York'], coordinate: null })).toBeNull();
    expect(find({ labels: ['Home in Albany, Georgia'], coordinate: null })).toBeNull();
  });

  test('matches by boundary', () => {
    expect(find({ labels: ['Home in Menands, New York'], coordinate: { lat: 42.65, lng: -73.8 } })).toBe(
      'Albany, New York',
    );
  });

  test("doesn't use a country's coarse boundary when the label names a region", () => {
    // Inside the (square) Mexico test shape, but labelled as Texas.
    expect(find({ labels: ['Home in El Paso, Texas'], coordinate: { lat: 31.7, lng: -106.4 } })).toBeNull();
    expect(find({ labels: ['Loft in Oaxaca'], coordinate: { lat: 17.06, lng: -96.72 } })).toBe('Mexico');
  });
});
