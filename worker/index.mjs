import { createPublicMarketService } from "../scripts/web/feeds/market/public-market.mjs";
import { createEdgeMarket } from "./edge-market.mjs";
import { createPollTier, pollFloorSeconds } from "./poll-tier.mjs";

// One service per isolate keeps the Yahoo session cookie warm and reuses its own copy for 10 s (under the shortest
// fresh window, 15 s at the 30 s tier); the data center shares the serialised response through the Cache API
// (edge-market.mjs) and counts its visitors to pick the poll interval (poll-tier.mjs).
const cache = globalThis.caches?.default ?? null;
const market = createEdgeMarket({ service: createPublicMarketService({ responseTtlMs: 10_000 }), cache, poll: createPollTier({ cache }) });
const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" };
const json = (body, status, cache, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, "Cache-Control": cache, ...extra } });

/**
 * @public Cloudflare Workers loads this module as wrangler.jsonc "main" and calls its fetch handler.
 * Only /api/* reaches this Worker (see assets.run_worker_first); site files come from dist-public.
 * Emergency switch: the MARKET_API secret set to "off" answers 503 with Retry-After without touching Yahoo
 * (`wrangler secret put MARKET_API`, then `wrangler secret delete MARKET_API` to resume). Secrets survive deploys.
 * MARKET_POLL_SECONDS (e.g. "120") is the slowest-wins floor on the poll interval for every data center at once.
 */
export default {
  async fetch(request, env = {}, ctx = { waitUntil() {} }) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/market/UAMY") return json({ error: "Not found" }, 404, "no-store");
    if (request.method !== "GET" || url.search) return json({ error: "Unsupported public market request" }, 400, "no-store");
    if (String(env.MARKET_API ?? "").trim().toLowerCase() === "off") return json({ error: "Market data paused" }, 503, "no-store", { "Retry-After": "600" });
    return market.handle(request, ctx, { floorS: pollFloorSeconds(env.MARKET_POLL_SECONDS) });
  },
};
