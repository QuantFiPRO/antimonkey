import { test } from "vitest";
import assert from "node:assert/strict";
import { createEdgeMarket, windowsFor } from "./edge-market.mjs";
import { createPollTier } from "./poll-tier.mjs";
import worker from "./index.mjs";

const T0 = Date.parse("2026-12-07T20:00Z");
// Without a poll tier the Worker hands out 60 s: fresh 30 s, stale 45 s, stale-on-error 115 s.
const { freshMs: FRESH_MS, staleMs: STALE_MS, staleOnErrorMs: STALE_ON_ERROR_MS } = windowsFor(60);

// A Cache API double with the same contract as caches.default: put stores a copy, match returns a fresh Response.
function memoryCache() {
  const store = new Map();
  return {
    puts: 0,
    async put(key, response) { this.puts++; store.set(String(key), { body: await response.text(), headers: [...response.headers] }); },
    async match(key) {
      const hit = store.get(String(key));
      return hit ? new Response(hit.body, { headers: hit.headers }) : undefined;
    },
  };
}

function fixture({ withPoll = false } = {}) {
  let clock = T0;
  let fail = false;
  let calls = 0;
  const service = { async get() {
    calls++;
    if (fail) throw new Error("upstream down");
    return { symbol: "UAMY", fetchedAt: clock, price: 4 + calls };
  } };
  const background = [];
  const ctx = { waitUntil(promise) { background.push(promise); } };
  const cache = memoryCache();
  const now = () => clock;
  const edge = createEdgeMarket({ service, cache, now, poll: withPoll ? createPollTier({ cache, now }) : null });
  const request = (pollS) => new Request("https://antimonkey.app/api/market/UAMY", pollS ? { headers: { "X-Market-Poll": String(pollS) } } : {});
  return {
    edge, cache, ctx, request, background,
    calls: () => calls, advance: ms => { clock += ms; }, fail: value => { fail = value; },
    settle: () => Promise.all(background.splice(0)),
  };
}

test("one upstream load fills the data-center cache; later requests are hits that never call upstream", async () => {
  const f = fixture();
  const first = await f.edge.handle(f.request(), f.ctx);
  assert.equal(first.headers.get("X-Market-Cache"), "MISS");
  assert.equal((await first.json()).price, 5);
  for (let i = 0; i < 20; i++) {
    const hit = await f.edge.handle(f.request(), f.ctx);
    assert.equal(hit.headers.get("X-Market-Cache"), "HIT");
    assert.equal((await hit.json()).price, 5);
  }
  assert.equal(f.calls(), 1);
});

test("concurrent misses in one isolate share a single upstream load", async () => {
  const f = fixture();
  const responses = await Promise.all(Array.from({ length: 50 }, () => f.edge.handle(f.request(), f.ctx)));
  assert.equal(f.calls(), 1);
  assert.ok(responses.every(r => r.status === 200));
});

test("a stale copy is served immediately and refreshed in the background", async () => {
  const f = fixture();
  await f.edge.handle(f.request(), f.ctx);
  f.advance(FRESH_MS + 1);
  const stale = await f.edge.handle(f.request(), f.ctx);
  assert.equal(stale.headers.get("X-Market-Cache"), "STALE");
  assert.equal((await stale.json()).price, 5);
  await f.settle();
  const next = await f.edge.handle(f.request(), f.ctx);
  assert.equal(next.headers.get("X-Market-Cache"), "HIT");
  assert.equal((await next.json()).price, 6);
});

test("a lone visitor polling once a minute gets a fresh load each poll, not the previous poll's copy", async () => {
  const f = fixture();
  await f.edge.handle(f.request(), f.ctx);
  f.advance(60_000);
  const next = await f.edge.handle(f.request(), f.ctx);
  assert.equal(next.headers.get("X-Market-Cache"), "MISS");
  assert.equal(Number(next.headers.get("X-Market-Fetched-At")), T0 + 60_000);
});

test("a lone visitor polling every 30 s in a quiet data center gets a fresh load each poll", async () => {
  const f = fixture({ withPoll: true });
  const first = await f.edge.handle(f.request(), f.ctx);
  await f.settle();
  // A new isolate reads the data center's count before answering: one visitor, so 30 s, with the estimate alongside.
  assert.equal(first.headers.get("X-Market-Poll"), "30");
  assert.equal(first.headers.get("X-Market-Visitors"), "1");
  f.advance(30_000);
  const next = await f.edge.handle(f.request(30), f.ctx);
  await f.settle();
  assert.equal(next.headers.get("X-Market-Poll"), "30");
  assert.equal(next.headers.get("X-Market-Cache"), "MISS");
  assert.equal(Number(next.headers.get("X-Market-Fetched-At")), T0 + 30_000);
});

test("a slower poll means fewer requests, not older quotes: windows stop at the 60 s values", async () => {
  const f = fixture({ withPoll: true });
  const first = await f.edge.handle(f.request(), f.ctx, { floorS: 300 });
  assert.equal(first.headers.get("X-Market-Poll"), "300");
  f.advance(20_000);
  assert.equal((await f.edge.handle(f.request(300), f.ctx, { floorS: 300 })).headers.get("X-Market-Cache"), "HIT");
  f.advance(30_000);
  const fifty = await f.edge.handle(f.request(300), f.ctx, { floorS: 300 });
  assert.equal(fifty.headers.get("X-Market-Cache"), "MISS", "a 50 s old copy is past the 45 s stale cap at every tier");
  assert.equal(f.calls(), 2);
});

test("an upstream failure serves the last copy the client still accepts, then a 503 with Retry-After", async () => {
  const f = fixture();
  await f.edge.handle(f.request(), f.ctx);
  f.fail(true);
  f.advance(STALE_MS + 1);
  const kept = await f.edge.handle(f.request(), f.ctx);
  assert.equal(kept.status, 200);
  assert.equal(kept.headers.get("X-Market-Cache"), "STALE-ERROR");
  f.advance(STALE_ON_ERROR_MS);
  const down = await f.edge.handle(f.request(), f.ctx);
  assert.equal(down.status, 503);
  assert.equal(down.headers.get("Retry-After"), "60");
  assert.equal(down.headers.get("Cache-Control"), "no-store");
});

test("works without a Cache API (local preview): the isolate still serialises once per load", async () => {
  let calls = 0;
  const edge = createEdgeMarket({ service: { async get() { calls++; return { fetchedAt: T0 }; } }, cache: null, now: () => T0 });
  const a = await edge.handle(new Request("https://x.test/api/market/UAMY"), { waitUntil() {} });
  assert.equal(a.status, 200);
  assert.equal(calls, 1);
});

test("the MARKET_API kill switch answers 503 without touching the market service", async () => {
  const res = await worker.fetch(new Request("https://antimonkey.app/api/market/UAMY"), { MARKET_API: "off" }, { waitUntil() {} });
  assert.equal(res.status, 503);
  // PowerShell pipes "off" with a trailing CRLF into `wrangler secret put`.
  const piped = await worker.fetch(new Request("https://antimonkey.app/api/market/UAMY"), { MARKET_API: "Off\r\n" }, { waitUntil() {} });
  assert.equal(piped.status, 503);
  assert.equal(res.headers.get("Retry-After"), "600");
  const other = await worker.fetch(new Request("https://antimonkey.app/api/notes"), {}, { waitUntil() {} });
  assert.equal(other.status, 404);
  const query = await worker.fetch(new Request("https://antimonkey.app/api/market/UAMY?ticker=AAPL"), {}, { waitUntil() {} });
  assert.equal(query.status, 400);
});
