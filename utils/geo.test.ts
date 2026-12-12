import { describe, expect, test } from 'bun:test';
import { SAMPLE_GEO } from './samples';
import { formatDegrees, parseDegrees, withinLimits } from './geo';

describe('withinLimits (Richmond / Rome / Pittsburgh / Quincy box)', () => {
  const inside = (lat: number, lng: number) => withinLimits({ lat, lng }, SAMPLE_GEO);

  test('keeps places inside the box', () => {
    expect(inside(40.68, -73.94)).toBe(true); // Brooklyn
    expect(inside(42.89, -78.88)).toBe(true); // Buffalo
    expect(inside(41.82, -71.41)).toBe(true); // Providence
  });

  test('drops places past each limit', () => {
    expect(inside(36.85, -75.98)).toBe(false); // Virginia Beach: south of Richmond
    expect(inside(41.5, -81.69)).toBe(false); // Cleveland: west of Pittsburgh
    expect(inside(44.48, -73.21)).toBe(false); // Burlington, VT: north of Rome
    expect(inside(41.67, -70.3)).toBe(false); // Cape Cod: east of Quincy
  });

  test('ignores disabled limits', () => {
    const noSouth = { ...SAMPLE_GEO, south: { ...SAMPLE_GEO.south, enabled: false } };
    expect(withinLimits({ lat: 36.85, lng: -75.98 }, noSouth)).toBe(true);
  });
});

test('parseDegrees', () => {
  expect(parseDegrees('37.54')).toBe(37.54);
  expect(parseDegrees('-77.4')).toBe(-77.4);
  expect(parseDegrees('80 W')).toBe(-80);
  expect(parseDegrees('37.5°N')).toBe(37.5);
  expect(parseDegrees('Richmond, VA')).toBeNull();
});

test('formatDegrees', () => {
  expect(formatDegrees(37.5407, 'south')).toBe('37.54°N');
  expect(formatDegrees(-79.9959, 'west')).toBe('80.00°W');
});
