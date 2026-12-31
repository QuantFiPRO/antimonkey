import { test } from "vitest";
import assert from "node:assert/strict";
import { createPublicMarketService, publicMarketMiddleware } from "./public-market.mjs";

const now = Date.parse("2026-10-02T20:00Z");
const chart = { chart: { result: [{ meta: { symbol: "UAMY", regularMarketPrice: 3.99 }, timestamp: [1790880600, 1790967000],
  indicators: { quote: [{ open: [4.2, 4.25], high: [4.3, 4.25], low: [4.1, 3.98], close: [4.13, 3.99], volume: [5_000_000, 4_370_000] }] } }] } };
const summary = { quoteSummary: { result: [{ summaryDetail: { marketCap: { raw: 597_180_800 } },
  calendarEvents: { earnings: { earningsDate: [{ raw: Date.parse("2026-11-16T20:00Z") / 1000 }] } } }] } };

function fixture() {
  const calls = [];
  let clock = now;
  let failQuote = false;
  let failIntraday = false;
  const service = createPublicMarketService({ now: () => clock, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    if (url === "https://fc.yahoo.com/") return new Response("", { status: 404, headers: { "Set-Cookie": "session=server-only; Secure; HttpOnly" } });
    if (url.includes("getcrumb")) return new Response("server-only-crumb");
    if (url.includes("quoteSummary")) return Response.json(summary);
    if (failQuote && url.includes("interval=1d&range=5d")) return new Response("", { status: 429 });
    if (failIntraday && url.includes("interval=1m&")) return new Response("", { status: 503 });
    return Response.json({ chart: { result: [{ ...chart.chart.result[0],
      meta: { ...chart.chart.result[0].meta, dataGranularity: new URL(url).searchParams.get("interval") } }] } });
  } });
  return { service, calls, advance: milliseconds => { clock += milliseconds; }, fail: () => { failQuote = true; }, failIntraday: () => { failIntraday = true; } };
}

test("coalesces callers, keeps auth on the server and refreshes the quote each minute", async () => {
  const f = fixture();
  const [a, b] = await Promise.all([f.service.get(), f.service.get()]);
  assert.equal(a, b);
  assert.equal(a.marketCap, 597_180_800);
  assert.equal(a.nextEarningsDate, "2026-11-16T20:00:00.000Z");
  assert.equal(a.quote.price, 3.99);
  assert.equal(a.tiers["1m"].length, 2);
  assert.equal(f.calls.find(call => call.url.includes("interval=1m&")).url.includes("includePrePost=true"), true);
  const minuteQuery = new URL(f.calls.find(call => call.url.includes("interval=1m&")).url).searchParams;
  assert.equal(Number(minuteQuery.get("period2")), now / 1000);
  assert.equal(Number(minuteQuery.get("period2")) - Number(minuteQuery.get("period1")), 7 * 86400);
  assert.equal(f.calls.find(call => call.url.includes("interval=5m&")).url.includes("includePrePost=false"), true);
  assert.equal(JSON.stringify(a).includes("server-only"), false);
  assert.equal(f.calls.find(call => call.url.includes("quoteSummary")).options.headers.Cookie, "session=server-only");
  const before = f.calls.length;
  assert.equal(await f.service.get(), a);
  assert.equal(f.calls.length, before);
  f.advance(60_001);
  assert.equal((await f.service.get()).fetchedAt, now + 60_001);
  assert.equal(f.calls.length - before, 2); // current quote and 1-minute tier only
});

test("a failed quote rejects rather than returning the previous response as current", async () => {
  const f = fixture(); await f.service.get(); f.advance(60_001); f.fail();
  await assert.rejects(f.service.get());
  const before = f.calls.length;
  await assert.rejects(f.service.get());
  assert.equal(f.calls.length, before); // bounded retry backoff
});

test("an optional failed tier keeps its previous real bars", async () => {
  const f = fixture(); const before = await f.service.get(); f.advance(60_001); f.failIntraday();
  const after = await f.service.get();
  assert.deepEqual(after.tiers["1m"], before.tiers["1m"]);
  assert.equal(after.quote.price, 3.99);
});

async function responseFor(request, service) {
  let resolve;
  const result = new Promise(done => { resolve = done; });
  const response = { statusCode: 200, headers: {}, setHeader(name, value) { this.headers[name] = value; },
    end(body) { resolve({ status: this.statusCode, headers: this.headers, body }); } };
  publicMarketMiddleware(service)(request, response, () => resolve({ next: true }));
  return result;
}

test("middleware only serves the fixed GET path without accepting proxy arguments", async () => {
  const f = fixture();
  for (const req of [{ url: "/api/market/UAMY?url=https://example.com", method: "GET" }, { url: "/api/market/UAMY", method: "POST" }]) {
    assert.equal((await responseFor(req, f.service)).status, 400);
  }
  assert.equal(f.calls.length, 0);
  assert.deepEqual(await responseFor({ url: "/api/market/OTHER", method: "GET" }, f.service), { next: true });
  const valid = await responseFor({ url: "/api/market/UAMY", method: "GET" }, f.service);
  assert.equal(valid.status, 200);
  assert.equal(JSON.parse(valid.body).quote.price, 3.99);
});

test("upstream failures return a generic 503 without exposing credentials or URLs", async () => {
  const response = await responseFor({ url: "/api/market/UAMY", method: "GET" }, { get: async () => { throw Error("server-only-crumb"); } });
  assert.equal(response.status, 503);
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(response.body, '{"error":"Market data unavailable"}');
});
