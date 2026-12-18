const NOMINATIM = 'https://nominatim.openstreetmap.org/search?';

export type NominatimReply = { ok: true; body: unknown } | { ok: false; status: number } | { network: true };

/**
 * The settings live on Airbnb's own page, where Airbnb's network rules apply. Place lookups go out
 * from here instead. Only OpenStreetMap's search endpoint is reachable, whatever the page asks for.
 */
export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'hunter:nominatim' || typeof message.query !== 'string') return;
    const reply = async (): Promise<NominatimReply> => {
      try {
        const res = await fetch(NOMINATIM + message.query);
        return res.ok ? { ok: true, body: await res.json() } : { ok: false, status: res.status };
      } catch {
        return { network: true };
      }
    };
    void reply().then(sendResponse);
    return true; // answer asynchronously
  });
});
