/** Airbnb answered 429 (or 503): slow down and retry rather than give up. */
export class RateLimited extends Error {
  constructor(
    readonly url: string,
    readonly retryAfterMs: number | null,
  ) {
    super(`rate limited on ${url}`);
  }
}

/** Retry-After in ms, from seconds or an HTTP date. */
export function retryAfter(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return seconds * 1000;
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

export const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(done, ms);
    function done() {
      signal.removeEventListener('abort', abort);
      resolve();
    }
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });

/**
 * Paces every request this tab makes to Airbnb. Requests start at least `gap`
 * apart; a 429 pauses everyone and widens the gap, so the tab settles at a
 * rate Airbnb accepts. Shared across hunts, so Rescan doesn't reset it.
 */
export class Pacer {
  private nextStart = 0;
  private strikes = 0;
  pausedUntil = 0;

  constructor(
    private gap = 400,
    private readonly now: () => number = Date.now,
  ) {}

  get currentGap(): number {
    return this.gap;
  }

  async slot(signal: AbortSignal) {
    for (;;) {
      const now = this.now();
      const at = Math.max(this.nextStart, this.pausedUntil);
      if (at <= now) {
        this.nextStart = now + this.gap;
        return;
      }
      await sleep(at - now, signal);
    }
  }

  ok() {
    this.strikes = 0;
  }

  /** Back off after a 429: honour Retry-After, else 5s, 10s, 20s… up to a minute. */
  limited(retryAfterMs: number | null) {
    this.strikes++;
    this.gap = Math.min(3000, Math.round(this.gap * 1.5));
    const wait = retryAfterMs ?? Math.min(60_000, 5000 * 2 ** (this.strikes - 1));
    this.pausedUntil = Math.max(this.pausedUntil, this.now() + wait);
    return wait;
  }
}
