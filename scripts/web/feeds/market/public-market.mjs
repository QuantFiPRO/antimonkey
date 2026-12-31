import { parseYahooBars, parseYahooKeyStats, parseYahooQuote, yahooIntradayQuery } from "../../../../src/shared/utils/market/sessions/prices/yahooMarket.ts";

const USER_AGENT = "Mozilla/5.0";
const MINUTE = 60_000;
const TIERS = {
  "1m": { interval: "1m", ttl: MINUTE }, // bounded rolling week via yahooIntradayQuery
  "5m": { interval: "5m", range: "1mo", ttl: 5 * MINUTE },
  "15m": { interval: "15m", range: "1mo", ttl: 15 * MINUTE },
  "1h": { interval: "1h", range: "2y", ttl: 60 * MINUTE },
  // Yahoo silently coarsens range=max to monthly candles even with interval=1d.
  // Six months covers all 90 daily volumes; older history comes from the approved seed.
  "1d": { interval: "1d", range: "6mo", ttl: 6 * 60 * MINUTE },
};

/** Fixed public UAMY data only. No arbitrary URL, ticker, credentials or private adapters. */
/** responseTtlMs: how long one assembled response is reused in this process (the Worker shortens it; edge-market.mjs shares copies). */
export function createPublicMarketService({ fetchImpl = fetch, now = Date.now, responseTtlMs = MINUTE } = {}) {
  const cache = new Map();
  const pending = new Map();
  let auth = null;
  let response = null;
  let responseAt = 0;
  let responsePending = null;
  let retryAt = 0;

  async function request(url, cookie) {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT, ...(cookie ? { Cookie: cookie } : {}) },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`Public market upstream returned ${res.status}`);
    return res;
  }

  async function cached(key, ttl, load) {
    const old = cache.get(key);
    if (old && now() - old.at < ttl) return old.value;
    if (pending.has(key)) return pending.get(key);
    const task = load().then(value => { cache.set(key, { at: now(), value }); return value; })
      .finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  }

  async function stats() {
    return cached("stats", 30 * MINUTE, async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!auth || auth.until < now()) {
          const cookieResponse = await fetchImpl("https://fc.yahoo.com/", {
            headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(12_000),
          });
          // fc.yahoo.com can return 404 while setting the required session cookie.
          const cookie = (cookieResponse.headers.getSetCookie?.() ?? []).map(value => value.split(";", 1)[0]).join("; ");
          const crumbResponse = await request("https://query2.finance.yahoo.com/v1/test/getcrumb", cookie);
          const crumb = (await crumbResponse.text()).trim();
          if (!crumb || crumb.includes("<") || crumb.length > 100) throw new Error("Public market authentication unavailable");
          auth = { cookie, crumb, until: now() + 30 * MINUTE };
        }
        const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/UAMY?modules=defaultKeyStatistics,summaryDetail,calendarEvents&crumb=${encodeURIComponent(auth.crumb)}`;
        try {
          const res = await request(url, auth.cookie);
          const value = parseYahooKeyStats(await res.json(), now());
          if (!value) throw new Error("Public market statistics unavailable");
          return value;
        } catch (error) {
          auth = null;
          if (attempt === 1) throw error;
        }
      }
    });
  }

  async function chart(interval, range) {
    const query = interval === "1m" ? yahooIntradayQuery(now()) : `interval=${interval}&range=${range}&includePrePost=false`;
    const res = await request(`https://query1.finance.yahoo.com/v8/finance/chart/UAMY?${query}`);
    return res.json();
  }

  async function load() {
    // The required quote rejects on failure; failed optional tiers cannot replace real bars.
    const [quoteResult, statsResult, ...tierResults] = await Promise.allSettled([
      chart("1d", "5d"), stats(),
      ...Object.entries(TIERS).map(([key, { interval, range, ttl }]) => cached(key, ttl, async () => {
        const bars = parseYahooBars(await chart(interval, range), interval);
        if (!bars.length) throw new Error(`Public market ${key} bars unavailable`);
        return bars;
      })),
    ]);
    if (quoteResult.status !== "fulfilled") throw quoteResult.reason;
    const quote = parseYahooQuote(quoteResult.value, "UAMY");
    if (!quote) throw new Error("Public market quote unavailable");
    const keyStats = statsResult.status === "fulfilled" ? statsResult.value : cache.get("stats")?.value;
    const tiers = Object.fromEntries(Object.keys(TIERS).map((key, index) => [key,
      tierResults[index].status === "fulfilled" ? tierResults[index].value : cache.get(key)?.value ?? [],
    ]));
    // Replace the most recent daily candles with the quote request's current session.
    const daily = new Map(tiers["1d"].map(bar => [bar.time, bar]));
    for (const bar of parseYahooBars(quoteResult.value)) daily.set(bar.time, bar);
    tiers["1d"] = [...daily.values()].sort((a, b) => a.time - b.time);
    return {
      symbol: "UAMY", fetchedAt: now(), quote, tiers,
      marketCap: keyStats?.marketCap || (keyStats?.sharesOutstanding ? quote.price * keyStats.sharesOutstanding : quote.marketCap || null),
      nextEarningsDate: keyStats?.nextEarningsDate?.toISOString() ?? null,
    };
  }

  return {
    async get() {
      if (response && now() - responseAt < responseTtlMs) return response;
      if (responsePending) return responsePending;
      if (now() < retryAt) throw new Error("Public market temporarily unavailable");
      responsePending = load().then(value => {
        response = value; responseAt = now(); return value;
      }).catch(error => { retryAt = now() + MINUTE; throw error; }).finally(() => { responsePending = null; });
      return responsePending;
    },
  };
}

export function publicMarketMiddleware(service = createPublicMarketService()) {
  return (req, res, next) => {
    const path = (req.url ?? "").split("?", 1)[0];
    if (path !== "/api/market/UAMY") { next(); return; }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET" || (req.url ?? "").includes("?")) {
      res.statusCode = 400; res.end(JSON.stringify({ error: "Unsupported public market request" })); return;
    }
    void service.get().then(value => {
      res.setHeader("Cache-Control", "public, max-age=15");
      res.end(JSON.stringify(value));
    }, () => {
      res.statusCode = 503; res.setHeader("Cache-Control", "no-store");
      res.end(JSON.stringify({ error: "Market data unavailable" }));
    });
  };
}

export function publicMarketPlugin() {
  const middleware = publicMarketMiddleware();
  return {
    name: "antimonkey-public-market",
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
