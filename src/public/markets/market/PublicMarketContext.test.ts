import { describe, expect, it } from "vitest";
import { emptyChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";
import { parseYahooQuote } from "../../../shared/utils/market/sessions/prices/yahooMarket";
import { maxQuoteAgeMs, pollIntervalMs, retryDelayMs, validatePublicMarketData } from "./PublicMarketContext";

const quote = parseYahooQuote({ chart: { result: [{ meta: { symbol: "UAMY", regularMarketPrice: 4 }, timestamp: [1], indicators: { quote: [{ close: [4] }] } }] } }, "UAMY");
const value = { symbol: "UAMY", fetchedAt: 1234, quote, marketCap: 597_180_800, nextEarningsDate: "2026-11-16T20:00:00Z", tiers: emptyChartSnapshot("UAMY", 0).tiers };
describe("public market response validation", () => {
  it("accepts current market fields and nullable statistics", () => {
    expect(validatePublicMarketData(value)).toEqual(value);
    expect(validatePublicMarketData({ ...value, marketCap: null, nextEarningsDate: null })).not.toBeNull();
  });
  it("rejects other symbols, malformed prices, dates and chart bars", () => {
    for (const invalid of [null, {}, { ...value, symbol: "OTHER" }, { ...value, quote: { ...quote, price: NaN } },
      { ...value, nextEarningsDate: "unknown" }, { ...value, marketCap: -1 }, { ...value, tiers: { "1d": [] } }]) {
      expect(validatePublicMarketData(invalid)).toBeNull();
    }
  });
});

describe("paused market API back-off", () => {
  it("waits at least one poll and at most fifteen minutes", () => {
    expect(retryDelayMs(null)).toBe(60_000);
    expect(retryDelayMs("10")).toBe(60_000);
    expect(retryDelayMs("600")).toBe(600_000);
    expect(retryDelayMs("86400")).toBe(900_000);
    expect(retryDelayMs("soon")).toBe(60_000);
  });
});

describe("Worker-driven poll interval", () => {
  it("follows the X-Market-Poll hint within 30 s to 15 min, defaulting to 60 s", () => {
    expect(["30", "60", "120", "300", "600"].map(pollIntervalMs)).toEqual([30_000, 60_000, 120_000, 300_000, 600_000]);
    expect(["5", "86400"].map(pollIntervalMs)).toEqual([30_000, 900_000]);
    expect([null, "", "fast", "-30"].map(pollIntervalMs)).toEqual([60_000, 60_000, 60_000, 60_000]);
  });
  it("keeps a quote for one interval plus a minute, and backs off at least one interval", () => {
    expect(maxQuoteAgeMs(120_000)).toBe(180_000);
    expect(retryDelayMs("60", 300_000)).toBe(300_000);
    expect(retryDelayMs(null, 30_000)).toBe(30_000);
  });
});
