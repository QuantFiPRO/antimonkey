// How often public clients poll /api/market/UAMY, chosen from how many visitors this Cloudflare data center is serving:
// every 30 s while quiet, then 1, 2, 5 and 10 minutes as it gets busier. Each poll is one billed Worker request
// (Workers Free: 100k a day per account), so the interval stretches as traffic grows.
//
// Visitors are counted per data center through the Cache API, which every isolate there shares (one isolate sees only
// a slice: the stress test saw 30+ isolates in one data center). A request from a client polling every p seconds counts
// as p / window visitors, so stretching the interval does not shrink the count and flip the tier straight back. Each
// isolate adds its share to 20 s buckets every few seconds; a lost update under contention only undercounts slightly.
//
// This is load shedding per data center, not a quota guard: no data center sees the account-wide total. That is
// launch-watch's job (scripts/web/launch/launch-watch.mjs), and MARKET_POLL_SECONDS sets a floor everywhere at once.

export const POLL_TIERS_S = [30, 60, 120, 300, 600];
/** A data center with at least STEP_UP_VISITORS[i] visitors moves to POLL_TIERS_S[i + 1] or slower. */
export const STEP_UP_VISITORS = [15, 60, 200, 600];
/** Step down one tier only below this share of its boundary, and not within STEP_DOWN_HOLD_MS of the last change. */
export const STEP_DOWN_SHARE = 0.6;
export const STEP_DOWN_HOLD_MS = 120_000;
export const BUCKET_MS = 20_000;
export const WINDOW_BUCKETS = 6;
export const FLUSH_MS = 5_000;
/** Interval for clients that do not say theirs, and the answer when the count cannot be read. */
export const DEFAULT_POLL_S = 60;
/** Clients send the interval they are polling at; the response carries the interval to use next. */
export const POLL_HEADER = "X-Market-Poll";
/** This data center's rounded visitor estimate, on every answer, so launch-watch can see the counter working. */
export const VISITORS_HEADER = "X-Market-Visitors";

/** The slowest tier the visitor count calls for. */
export function tierIndexFor(visitors) {
  let index = 0;
  while (index < STEP_UP_VISITORS.length && visitors >= STEP_UP_VISITORS[index]) index++;
  return index;
}

/** A client's own interval, trusted only when it is one of the tiers (old clients and bots count as 60 s). */
export function clientPollSeconds(value) {
  const seconds = Number(value);
  return POLL_TIERS_S.includes(seconds) ? seconds : DEFAULT_POLL_S;
}

/** MARKET_POLL_SECONDS: the owner's minimum interval for every data center, rounded up to a tier; unset or invalid = 0. */
export function pollFloorSeconds(value) {
  const seconds = Number(String(value ?? "").trim());
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return POLL_TIERS_S.find(tier => tier >= seconds) ?? POLL_TIERS_S.at(-1);
}

/** @param {{ cache?: Cache | null, now?: () => number }} options */
export function createPollTier({ cache = null, now = Date.now } = {}) {
  let pendingMs = 0;
  let lastFlush = -Infinity;
  let flushing = null;
  let tierIndex = null;
  let changedAt = 0;
  let visitors = 0;

  const key = (origin, bucket) => new URL(`/__edge/market/load/${bucket}`, origin).toString();
  const readMs = async url => Number(await (await cache.match(url))?.text()) || 0;

  function decide(count, t) {
    visitors = count;
    const target = tierIndexFor(count);
    if (tierIndex === null || target > tierIndex) { tierIndex = target; changedAt = t; return; }
    if (target < tierIndex && t - changedAt >= STEP_DOWN_HOLD_MS && count < STEP_UP_VISITORS[tierIndex - 1] * STEP_DOWN_SHARE) {
      tierIndex -= 1;
      changedAt = t;
    }
  }

  async function flush(origin, t) {
    const bucket = Math.floor(t / BUCKET_MS) * BUCKET_MS;
    const amount = pendingMs;
    pendingMs = 0;
    const current = key(origin, bucket);
    const stored = await readMs(current) + amount;
    if (amount > 0) {
      await cache.put(current, new Response(String(stored), { headers: { "Cache-Control": `public, max-age=${(WINDOW_BUCKETS + 2) * BUCKET_MS / 1000}` } }));
    }
    const earlier = await Promise.all(Array.from({ length: WINDOW_BUCKETS }, (_, i) => readMs(key(origin, bucket - (i + 1) * BUCKET_MS))));
    const spanMs = t - (bucket - WINDOW_BUCKETS * BUCKET_MS);
    decide((stored + earlier.reduce((a, b) => a + b, 0)) / spanMs, t);
  }

  return {
    /**
     * Counts this request; resolves to the interval (seconds) to hand back to its client and the visitor estimate.
     * An isolate that is new, or idle for a whole window, waits for the count (a few Cache API reads) rather than
     * answering a guess; otherwise the count is refreshed in the background.
     * @param {Request} request @param {{ waitUntil(p: Promise<unknown>): void }} ctx
     * @param {{ floorS?: number }} [options] floorS: the owner's minimum interval (MARKET_POLL_SECONDS). It slows the
     *   answer but never enters the count, so deleting it hands control straight back to the count.
     */
    async observe(request, ctx, { floorS = 0 } = {}) {
      const t = now();
      if (tierIndex !== null && t - lastFlush > WINDOW_BUCKETS * BUCKET_MS) tierIndex = null;
      const handedS = () => Math.max(tierIndex !== null ? POLL_TIERS_S[tierIndex] : DEFAULT_POLL_S, floorS);
      // A claimed interval counts for no more than the one this client is being handed, so a forged slow claim cannot
      // inflate the count and push a data center onto longer intervals.
      pendingMs += Math.min(clientPollSeconds(request.headers.get(POLL_HEADER)), handedS()) * 1000;
      if (cache && !flushing && t - lastFlush >= FLUSH_MS) {
        lastFlush = t;
        flushing = flush(request.url, t).catch(() => {}).finally(() => { flushing = null; });
        ctx.waitUntil(flushing);
      }
      if (tierIndex === null && flushing) await flushing;
      return { pollS: handedS(), visitors: Math.round(visitors) };
    },
    /** For tests and diagnostics. */
    state: () => ({ tierIndex, visitors }),
  };
}
