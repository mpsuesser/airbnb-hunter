import { parseListingDescription, parseSearchPage } from '@/utils/airbnb';
import type { HuntEntry } from '@/utils/ranking';
import { storage } from '#imports';
import { Pacer, RateLimited, retryAfter } from '@/utils/pacer';

const PAGE_CONCURRENCY = 2;
const DESCRIPTION_CONCURRENCY = 2;
const DESCRIPTION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Retries per request after Airbnb says "too many requests". */
const MAX_RATE_LIMIT_RETRIES = 4;

/** Params that change while paging through one search without changing the search itself. */
const VOLATILE_PARAMS = [
  'cursor',
  'pagination_search',
  'federated_search_session_id',
  'section_offset',
  'items_offset',
  'search_type',
  'source_impression_id',
  'previous_page_section_name',
];

export function isSearchPage(url: URL): boolean {
  return /^\/s\//.test(url.pathname);
}

/** Identifies a search independent of which results page is showing. */
export function searchKey(url: URL): string {
  const params = new URLSearchParams(url.search);
  for (const p of VOLATILE_PARAMS) params.delete(p);
  params.sort();
  return `${url.pathname}?${params}`;
}

interface CachedDescription {
  text: string;
  at: number;
}

const descriptionKey = (id: string) => `local:desc:${id}` as const;

async function fetchHtml(url: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { credentials: 'include', signal });
  if (res.status === 429 || res.status === 503) throw new RateLimited(url, retryAfter(res.headers.get('retry-after')));
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res.text();
}

const pacer = new Pacer();

/** Rate limits are expected and handled, so they stay out of chrome://extensions → Errors. */
function log(what: string, err: unknown) {
  if (err instanceof RateLimited) console.debug(`[airbnb-hunter] ${what}: still rate limited, gave up`);
  else console.warn(`[airbnb-hunter] ${what} failed`, err);
}

/** Runs `worker` over items with at most `limit` in flight. */
async function pool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>, signal: AbortSignal) {
  let next = 0;
  const run = async () => {
    while (next < items.length && !signal.aborted) {
      const item = items[next++]!;
      await worker(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}

/**
 * Collects every listing across every results page of one search, then
 * fetches full descriptions on request (cached across searches).
 */
export class Hunt {
  readonly key: string;
  readonly entries = new Map<string, HuntEntry>();
  /** Listing id → description text, or null when the listing page had none / failed. */
  readonly descriptions = new Map<string, string | null>();
  pagesTotal = 0;
  pagesLoaded = 0;
  pagesFailed = 0;
  descriptionsWanted = 0;
  error: string | null = null;
  /** Bumped on every change, so the UI can skip redundant renders. */
  version = 0;

  private readonly abort = new AbortController();
  private readonly requested = new Set<string>();
  private queue: string[] = [];
  private draining = false;

  constructor(
    private readonly url: URL,
    private readonly onChange: () => void,
  ) {
    this.key = searchKey(url);
  }

  get pagesDone(): boolean {
    return this.pagesTotal > 0 && this.pagesLoaded + this.pagesFailed >= this.pagesTotal;
  }

  /** True while Airbnb has asked us to slow down. */
  get paused(): boolean {
    return pacer.pausedUntil > Date.now();
  }

  get descriptionsDone(): number {
    let n = 0;
    for (const id of this.requested) if (this.descriptions.has(id)) n++;
    return n;
  }

  stop() {
    this.abort.abort();
  }

  /** Fetch through the shared pacer, retrying when Airbnb rate-limits us. */
  private async get(url: string, signal: AbortSignal): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      await pacer.slot(signal);
      try {
        const html = await fetchHtml(url, signal);
        pacer.ok();
        return html;
      } catch (err) {
        if (!(err instanceof RateLimited) || attempt >= MAX_RATE_LIMIT_RETRIES) throw err;
        pacer.limited(err.retryAfterMs);
        this.changed();
      }
    }
  }

  private changed() {
    this.version++;
    if (!this.abort.signal.aborted) this.onChange();
  }

  async start() {
    const signal = this.abort.signal;
    try {
      const first = new URL(this.url);
      for (const p of VOLATILE_PARAMS) first.searchParams.delete(p);
      const page1 = parseSearchPage(await this.get(first.href, signal));
      if (!page1) throw new Error("couldn't read search results");

      this.pagesTotal = Math.max(1, page1.pageCursors.length);
      const pages = new Map([[1, page1.listings]]);
      this.pagesLoaded = 1;
      this.collect(pages);

      // The page being viewed goes first, so its cards can be judged sooner.
      const current = this.url.searchParams.get('cursor');
      const rest = page1.pageCursors
        .slice(1)
        .map((cursor, i) => ({ cursor, page: i + 2 }))
        .sort((a, b) => Number(b.cursor === current) - Number(a.cursor === current));
      await pool(
        rest,
        PAGE_CONCURRENCY,
        async ({ cursor, page }) => {
          const url = new URL(first);
          url.searchParams.set('cursor', cursor);
          try {
            const parsed = parseSearchPage(await this.get(url.href, signal));
            if (!parsed) throw new Error('unreadable page');
            pages.set(page, parsed.listings);
            this.pagesLoaded++;
          } catch (err) {
            if (signal.aborted) return;
            this.pagesFailed++;
            log(`page ${page}`, err);
          }
          this.collect(pages);
        },
        signal,
      );
    } catch (err) {
      if (signal.aborted) return;
      this.error = err instanceof Error ? err.message : String(err);
      log('hunt', err);
      this.changed();
    }
  }

  /** Rebuild entries in page order so positions stay stable as pages arrive out of order. */
  private collect(pages: Map<number, HuntEntry['listing'][]>) {
    this.entries.clear();
    let position = 0;
    for (const page of [...pages.keys()].sort((a, b) => a - b)) {
      for (const listing of pages.get(page)!) {
        if (!this.entries.has(listing.id)) this.entries.set(listing.id, { listing, page, position: position++ });
      }
    }
    this.changed();
  }

  /** Ask for descriptions of these listings; earlier ids are fetched first. Idempotent. */
  async want(ids: string[]) {
    const fresh = ids.filter((id) => !this.requested.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) this.requested.add(id);
    this.descriptionsWanted = this.requested.size;

    // Storage throws once the extension has been reloaded under us; carry on without the cache.
    const cached = await storage.getItems(fresh.map(descriptionKey)).catch(() => []);
    const now = Date.now();
    for (const { key, value } of cached) {
      const hit = value as CachedDescription | null;
      if (hit && now - hit.at < DESCRIPTION_TTL_MS) this.descriptions.set(key.slice('local:desc:'.length), hit.text);
    }
    this.queue.push(...fresh.filter((id) => !this.descriptions.has(id)));
    this.changed();
    void this.drain();
  }

  private async drain() {
    if (this.draining) return;
    this.draining = true;
    const signal = this.abort.signal;
    try {
      while (this.queue.length > 0 && !signal.aborted) {
        const batch = this.queue.splice(0);
        await pool(
          batch,
          DESCRIPTION_CONCURRENCY,
          async (id) => {
            try {
              const text = parseListingDescription(await this.get(`/rooms/${id}`, signal));
              this.descriptions.set(id, text);
              if (text !== null) {
                await storage
                  .setItem<CachedDescription>(descriptionKey(id), { text, at: Date.now() })
                  .catch(() => undefined);
              }
            } catch (err) {
              if (signal.aborted) return;
              this.descriptions.set(id, null);
              log(`description ${id}`, err);
            }
            this.changed();
          },
          signal,
        );
      }
    } finally {
      this.draining = false;
    }
  }
}
