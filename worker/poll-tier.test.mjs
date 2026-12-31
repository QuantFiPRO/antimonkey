import { test } from "vitest";
import assert from "node:assert/strict";
import { BUCKET_MS, createPollTier, clientPollSeconds, pollFloorSeconds, STEP_DOWN_HOLD_MS, tierIndexFor, WINDOW_BUCKETS } from "./poll-tier.mjs";

// Same contract as caches.default: put stores a copy, match returns a fresh Response.
function memoryCache() {
  const store = new Map();
  return {
    async put(key, response) { store.set(String(key), await response.text()); },
    async match(key) { return store.has(String(key)) ? new Response(store.get(String(key))) : undefined; },
  };
}

const T0 = Date.parse("2026-12-08T15:00:00Z");

/** One data center: `isolates` isolates sharing one cache; `visitors` clients each polling at the interval they were last told. */
function dataCenter(isolates = 1) {
  let clock = T0;
  const cache = memoryCache();
  const tiers = Array.from({ length: isolates }, () => createPollTier({ cache, now: () => clock }));
  const pending = [];
  const ctx = { waitUntil(p) { pending.push(p); } };
  return {
    tiers,
    advance: ms => { clock += ms; },
    /** Each client polls at its own interval; runs `seconds` of traffic and returns the last interval handed out. */
    async run(clients, seconds, floorS = 0) {
      let last = 0;
      for (let s = 0; s < seconds; s++) {
        for (const client of clients) {
          if (s % client.pollS !== client.phase % client.pollS) continue;
          const tier = tiers[(client.id + s) % tiers.length];
          const request = new Request("https://antimonkey.app/api/market/UAMY", { headers: { "X-Market-Poll": String(client.pollS) } });
          client.pollS = last = (await tier.observe(request, ctx, { floorS })).pollS;
        }
        await Promise.all(pending.splice(0));
        clock += 1000;
      }
      return last;
    },
  };
}
const clients = n => Array.from({ length: n }, (_, id) => ({ id, pollS: 60, phase: id }));

test("tier boundaries: 30 s quiet, then 1, 2, 5 and 10 minutes", () => {
  assert.deepEqual([0, 14, 15, 59, 60, 199, 200, 599, 600, 10_000].map(tierIndexFor), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test("a quiet data center settles on 30 s", async () => {
  const dc = dataCenter();
  assert.equal(await dc.run(clients(3), 300), 30);
});

test("a busy data center moves to longer intervals, and the count does not flip back when clients slow down", async () => {
  const dc = dataCenter(8);
  const crowd = clients(120);
  await dc.run(crowd, 300);
  assert.ok(crowd.every(c => c.pollS === 120), `got ${[...new Set(crowd.map(c => c.pollS))]}`);
  await dc.run(crowd, 600);
  assert.ok(crowd.every(c => c.pollS === 120), "stays at 2 min while the crowd stays");
  const visitors = dc.tiers[0].state().visitors;
  assert.ok(visitors > 90 && visitors < 150, `visitor estimate ${visitors} for 120 clients spread over 8 isolates`);
});

test("stepping down waits for a sustained drop", async () => {
  const dc = dataCenter(2);
  const crowd = clients(80);
  await dc.run(crowd, 300);
  assert.equal(crowd[0].pollS, 120);
  const few = crowd.slice(0, 20);
  assert.equal(await dc.run(few, 60), 120, "no step down within the hold");
  await dc.run(few, STEP_DOWN_HOLD_MS / 1000 + (WINDOW_BUCKETS + 1) * BUCKET_MS / 1000);
  assert.equal(few[0].pollS, 60, "20 visitors is under 60% of the 60-visitor boundary: one step down to 1 min");
});

test("a visitor left on a slow tier after a spike gets back to 30 s within a couple of polls", async () => {
  const dc = dataCenter(4);
  const crowd = clients(250);
  await dc.run(crowd, 600);
  assert.equal(crowd[0].pollS, 300, "250 visitors: 5 min");
  const [last] = crowd;
  dc.advance(10 * 60_000);
  await dc.run([last], 3 * 300 + 1);
  assert.equal(last.pollS, 30);
});

test("deleting the MARKET_POLL_SECONDS floor hands control straight back to the count", async () => {
  const dc = dataCenter();
  const few = clients(3);
  assert.equal(await dc.run(few, 300, 300), 300);
  await dc.run(few, 301);
  assert.ok(few.every(c => c.pollS === 30), `got ${few.map(c => c.pollS)}`);
});

test("a forged slow claim counts for no more than the interval being handed out", async () => {
  const dc = dataCenter();
  // One request a second claiming 600 s would be ~600 visitors if trusted; clamped to the interval handed out
  // (30 s, then 60 s once it counts as 15+) it stays near 30–60.
  for (let s = 0; s < 120; s++) {
    const request = new Request("https://antimonkey.app/api/market/UAMY", { headers: { "X-Market-Poll": "600" } });
    await dc.tiers[0].observe(request, { waitUntil() {} });
    dc.advance(1000);
  }
  assert.ok(dc.tiers[0].state().visitors < 61, `estimate ${dc.tiers[0].state().visitors}`);
  assert.ok(dc.tiers[0].state().tierIndex <= 2);
});

test("with no cache the answer is the 60 s default", async () => {
  const request = new Request("https://antimonkey.app/api/market/UAMY");
  assert.deepEqual(await createPollTier({ cache: null }).observe(request, { waitUntil() {} }), { pollS: 60, visitors: 0 });
});

test("the owner's floor wins over a quiet count, and client headers are only trusted as tiers", async () => {
  const dc = dataCenter();
  await dc.run(clients(1), 120);
  const request = new Request("https://antimonkey.app/api/market/UAMY");
  assert.equal((await dc.tiers[0].observe(request, { waitUntil() {} }, { floorS: pollFloorSeconds(" 120\r\n") })).pollS, 120);
  assert.deepEqual(["90", "off", "", "-5"].map(pollFloorSeconds), [120, 0, 0, 0]);
  assert.equal(pollFloorSeconds("3600"), 600);
  assert.deepEqual(["30", "45", "1e9", null].map(clientPollSeconds), [30, 60, 60, 60]);
});
