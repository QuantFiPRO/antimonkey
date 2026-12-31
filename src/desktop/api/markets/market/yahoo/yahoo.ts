import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import type { QuoteData } from "../../../../../shared/support/model/types";
import { parseYahooBars,parseYahooQuote,yahooIntradayQuery } from "../../../../../shared/utils/market/sessions/prices/yahooMarket";

export async function fetchQuoteData(symbol: string): Promise<QuoteData | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d&includePrePost=false`;
    const res = await tauriFetch(url, { method: "GET", headers: { "User-Agent": "Mozilla/5.0" } });
    return res.status === 200 ? parseYahooQuote(await res.json(), symbol) : null;
  } catch (err) {
    console.error("Failed to fetch quote data:", err);
    return null;
  }
}

export interface YahooIntradayPoint {
  time: string;
  price: number;
  open?: number;
  high?: number;
  low?: number;
  volume: number;
}

/** Retain the sourced one-minute week, including extended hours. The shared
 * selector picks the latest session for 1D or the complete regular tape for 1W. */
export async function fetchYahooIntraday(symbol: string): Promise<YahooIntradayPoint[]> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${yahooIntradayQuery(Date.now())}`;
    const res = await tauriFetch(url, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (res.status !== 200) throw new Error(`Yahoo intraday returned ${res.status}`);
    const bars = parseYahooBars(await res.json(), "1m");
    return bars.map(bar => ({
      time: new Date(bar.time).toISOString(), price: bar.close, open: bar.open, high: bar.high, low: bar.low, volume: bar.volume,
    }));
  } catch (err) {
    // Expected fallback: Return no live bars and log the provider error so the chart retains its cached data.
    console.error("Failed to fetch Yahoo intraday data:", err);
    return [];
  }
}

export interface YahooOHLCVPoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export async function fetchYahooBars(url: string): Promise<YahooOHLCVPoint[]> {
  const res = await tauriFetch(url, {
    method: "GET",
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) return [];

  const timestamps = result.timestamp || [];
  const q = result.indicators?.quote?.[0] || {};
  const points: YahooOHLCVPoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    if (q.close?.[i] != null) {
      points.push({
        time: new Date(timestamps[i] * 1000).toISOString(),
        open: q.open?.[i] ?? 0,
        high: q.high?.[i] ?? 0,
        low: q.low?.[i] ?? 0,
        close: q.close[i],
        volume: q.volume?.[i] ?? 0,
      });
    }
  }
  return points;
}

export interface YahooSplitEvent {
  /** First session trading at the post-split price, "YYYY-MM-DD" (ET). */
  date: string;
  numerator: number;
  denominator: number;
}

/**
 * Corporate-action splits over the symbol's full listed history.
 *
 * The daily InfluxDB series stores Yahoo's *raw* close, so a split would leave one
 * fabricated move where the ingest job's rolling window meets older history. The
 * Historical page corrects for that using these events rather than trusting the
 * stored series. UAMY has none on record; the path exists for when that changes.
 */
export async function fetchYahooChartTier(
  symbol: string,
  interval: "5m" | "15m" | "1h",
  range: "1mo" | "2y",
): Promise<YahooOHLCVPoint[]> {
  try {
    return await fetchYahooBars(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}&includePrePost=false`,
    );
  } catch (error) {
    // Expected fallback: Leave this chart tier unrefreshed and log the provider error.
    console.error("Failed to fetch Yahoo chart tier:", error);
    return [];
  }
}

export async function fetchSplitEvents(symbol: string): Promise<YahooSplitEvent[]> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1mo&range=max&events=split`;
    const res = await tauriFetch(url, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (res.status !== 200) return [];
    const data = await res.json();
    const splits = data?.chart?.result?.[0]?.events?.splits;
    if (!splits || typeof splits !== "object") return [];

    return Object.values(splits as Record<string, unknown>)
      .map((raw) => {
        const s = raw as { date?: number; numerator?: number; denominator?: number };
        const seconds = typeof s.date === "number" ? s.date : 0;
        const numerator = typeof s.numerator === "number" ? s.numerator : 0;
        const denominator = typeof s.denominator === "number" ? s.denominator : 0;
        if (!seconds || numerator <= 0 || denominator <= 0) return null;
        return {
          date: new Date(seconds * 1000).toLocaleDateString("en-CA", {
            timeZone: "America/New_York",
          }),
          numerator,
          denominator,
        };
      })
      .filter((s): s is YahooSplitEvent => s !== null)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  } catch (err) {
    // Expected fallback: Omit unavailable split annotations and log the provider error.
    console.error("[Yahoo] fetchSplitEvents error:", err);
    return [];
  }
}

/**
 * The last few daily bars, including the in-progress session.
 *
 * InfluxDB's refresh timer only fires after the close, so during a live session
 * this is what supplies the current day. Five days back also covers weekends and
 * holidays, where `range=1d` returns nothing.
 */
export async function fetchRecentDailyBars(symbol: string): Promise<YahooOHLCVPoint[]> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d&includePrePost=false`;
    const res = await tauriFetch(url, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (res.status !== 200) return [];
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    if (!result) return [];

    const timestamps = result.timestamp || [];
    const q = result.indicators?.quote?.[0] || {};
    const points: YahooOHLCVPoint[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      if (q.close?.[i] == null) continue;
      points.push({
        time: new Date(timestamps[i] * 1000).toISOString(),
        open: q.open?.[i] ?? 0,
        high: q.high?.[i] ?? 0,
        low: q.low?.[i] ?? 0,
        close: q.close[i],
        volume: q.volume?.[i] ?? 0,
      });
    }
    return points;
  } catch (err) {
    // Expected fallback: Leave the recent-bars refresh empty and log the provider error.
    console.error("[Yahoo] fetchRecentDailyBars error:", err);
    return [];
  }
}

export { fetchKeyStats } from "./yahooProfile";
