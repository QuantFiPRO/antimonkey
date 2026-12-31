// The public UAMY market response, shared by every isolate in a Cloudflare data center through the Cache API.
// Without it each isolate fetched Yahoo itself and re-serialised ~1 MB of JSON per request (13–27 ms CPU measured,
// over Workers Free's 10 ms cap). A hit now streams the stored body: no JSON work and no upstream call.
//
// Each answer also carries the poll interval for its client (poll-tier.mjs). The freshness windows follow it down to
// the 30 s tier, so a lone visitor polling every p seconds always finds the copy their previous poll fetched older than
// the stale window and gets a new quote. They never exceed the 60 s values, so a slower poll means fewer requests,
// not older quotes.
import { DEFAULT_POLL_S, POLL_HEADER, POLL_TIERS_S, VISITORS_HEADER } from "./poll-tier.mjs";

/** Freshness windows for a poll interval. At 60 s and slower: fresh 30 s, stale 45 s; at 30 s: 15 s and 22.5 s. */
export function windowsFor(pollS) {
  const pollMs = pollS * 1000;
  return {
    /** A stored copy younger than this is served as-is. */
    freshMs: Math.min(pollMs / 2, 30_000),
    /** Up to this age a copy is served while one background refresh runs; under the poll interval. */
    staleMs: Math.min(pollMs * 0.75, 45_000),
    /** On an upstream failure a copy this old beats a 503 (the client drops quotes older than its interval + 60 s). */
    staleOnErrorMs: pollMs + 55_000,
  };
}

const HEADERS = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
const FETCHED_AT = "X-Market-Fetched-At";
const STORED_MAX_AGE_S = Math.ceil(windowsFor(POLL_TIERS_S.at(-1)).staleOnErrorMs / 1000);

/**
 * @param {{ service: { get(): Promise<{ fetchedAt: number }> }, cache?: Cache | null, now?: () => number,
 *   poll?: { observe(request: Request, ctx: unknown, options: { floorS?: number }): Promise<{ pollS: number, visitors: number }> } | null }} options
 */
export function createEdgeMarket({ service, cache = null, now = Date.now, poll = null }) {
  let lastValue = null;
  let lastBody = "";
  let refreshing = null;

  // Serialise once per upstream refresh, not once per request.
  const serialise = value => {
    if (value !== lastValue) { lastBody = JSON.stringify(value); lastValue = value; }
    return lastBody;
  };

  async function refresh(key) {
    const value = await service.get();
    const body = serialise(value);
    if (cache) {
      const stored = new Response(body, { headers: { ...HEADERS, "Cache-Control": `public, max-age=${STORED_MAX_AGE_S}`, [FETCHED_AT]: String(value.fetchedAt) } });
      await cache.put(key, stored).catch(() => {});
    }
    return { body, fetchedAt: value.fetchedAt };
  }

  // One refresh per isolate at a time, whoever asks.
  const refreshOnce = key => (refreshing ??= refresh(key).finally(() => { refreshing = null; }));

  return {
    /**
     * @param {Request} request @param {{ waitUntil(p: Promise<unknown>): void }} ctx
     * @param {{ floorS?: number }} [options] floorS: the owner's minimum poll interval (MARKET_POLL_SECONDS)
     */
    async handle(request, ctx, { floorS = 0 } = {}) {
      const key = new URL("/__edge/market/UAMY/v1", request.url).toString();
      const [cached, tier] = await Promise.all([
        cache ? cache.match(key).catch(() => null) : null,
        poll ? poll.observe(request, ctx, { floorS }) : { pollS: Math.max(DEFAULT_POLL_S, floorS), visitors: null },
      ]);
      const tierHeaders = { [POLL_HEADER]: String(tier.pollS), ...(tier.visitors === null ? {} : { [VISITORS_HEADER]: String(tier.visitors) }) };
      const respond = (body, fetchedAt, state) => new Response(body, {
        status: 200,
        headers: { ...HEADERS, "Cache-Control": "public, max-age=15", [FETCHED_AT]: String(fetchedAt), "X-Market-Cache": state, ...tierHeaders },
      });
      const { freshMs, staleMs, staleOnErrorMs } = windowsFor(tier.pollS);
      const fetchedAt = Number(cached?.headers.get(FETCHED_AT));
      const age = cached && Number.isFinite(fetchedAt) ? now() - fetchedAt : Infinity;
      if (age < freshMs) return respond(cached.body, fetchedAt, "HIT");
      if (age < staleMs) {
        ctx.waitUntil(refreshOnce(key).catch(() => {}));
        return respond(cached.body, fetchedAt, "STALE");
      }
      try {
        const fresh = await refreshOnce(key);
        await cached?.body?.cancel();
        return respond(fresh.body, fresh.fetchedAt, "MISS");
      } catch {
        if (age < staleOnErrorMs) return respond(cached.body, fetchedAt, "STALE-ERROR");
        await cached?.body?.cancel();
        return new Response(JSON.stringify({ error: "Market data unavailable" }), {
          status: 503, headers: { ...HEADERS, "Cache-Control": "no-store", "Retry-After": "60", ...tierHeaders },
        });
      }
    },
  };
}
