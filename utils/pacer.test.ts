import { describe, expect, test } from 'bun:test';
import { Pacer, retryAfter } from './pacer';

describe('retryAfter', () => {
  test('reads seconds', () => {
    expect(retryAfter('30')).toBe(30_000);
  });

  test('reads an HTTP date relative to now', () => {
    const now = Date.parse('Sat, 12 Dec 2026 10:00:00 GMT');
    expect(retryAfter('Sat, 12 Dec 2026 10:00:20 GMT', now)).toBe(20_000);
  });

  test('ignores a missing or unreadable header', () => {
    expect(retryAfter(null)).toBeNull();
    expect(retryAfter('soon')).toBeNull();
  });
});

describe('Pacer', () => {
  test('backs off 5s, 10s, 20s… capped at a minute, and widens the gap', () => {
    let now = 0;
    const pacer = new Pacer(400, () => now);
    expect([1, 2, 3, 4, 5, 6, 7].map(() => pacer.limited(null))).toEqual([
      5000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000,
    ]);
    expect(pacer.currentGap).toBe(3000);
    expect(pacer.pausedUntil).toBe(60_000);
  });

  test('honours Retry-After, and a success resets the backoff', () => {
    let now = 1000;
    const pacer = new Pacer(400, () => now);
    expect(pacer.limited(12_000)).toBe(12_000);
    expect(pacer.pausedUntil).toBe(13_000);
    pacer.ok();
    expect(pacer.limited(null)).toBe(5000);
  });

  test('spaces request starts by the gap', async () => {
    const pacer = new Pacer(30);
    const signal = new AbortController().signal;
    const start = Date.now();
    for (let i = 0; i < 3; i++) await pacer.slot(signal);
    expect(Date.now() - start).toBeGreaterThanOrEqual(55);
  });

  test('stops waiting when aborted', async () => {
    let now = 0;
    const pacer = new Pacer(400, () => now);
    pacer.limited(60_000);
    const abort = new AbortController();
    const waiting = pacer.slot(abort.signal);
    abort.abort();
    await expect(waiting).rejects.toBeDefined();
  });
});
