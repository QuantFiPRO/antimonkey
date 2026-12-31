import { describe, expect, it } from "vitest";
import { parseYahooBars, parseYahooKeyStats, parseYahooQuote } from "./yahooMarket";
import { averageSidebarVolume, sidebarEarnings } from "../quotes/sidebarMarket";
import { estimateNextEarnings } from "../quotes/earningsEstimate";

const chart = { chart: { result: [{ meta: { symbol: "UAMY", regularMarketPrice: 3.99, chartPreviousClose: 4.8 },
  timestamp: [1790880600, 1790967000], indicators: { quote: [{ open: [4.2, 4.25], high: [4.3, 4.25],
    low: [4.1, 3.98], close: [4.13, 3.99], volume: [5_000_000, 4_370_000] }] } }] } };

describe("the public and desktop Yahoo market parsers", () => {
  it("uses yesterday's daily close, rather than the range-start reference", () => {
    expect(parseYahooQuote(chart, "UAMY")).toMatchObject({ price: 3.99, previousClose: 4.13,
      changePercent: (3.99 - 4.13) / 4.13 * 100, open: 4.25, low: 3.98, high: 4.25,
      volume: 4_370_000, vwap: (4.25 + 3.98 + 3.99) / 3 });
  });
  it("does not manufacture a quote from an error or empty chart", () => {
    expect(parseYahooQuote({ chart: { result: null } }, "UAMY")).toBeNull();
    expect(parseYahooQuote({}, "UAMY")).toBeNull();
    expect(parseYahooQuote({ chart: { result: [{ meta: {}, timestamp: [] }] } }, "UAMY")).toBeNull();
  });
  it("retains OHLCV without inventing null close candles", () => {
    expect(parseYahooBars(chart)[1]).toEqual({ time: 1790967000000, open: 4.25, high: 4.25, low: 3.98, close: 3.99, volume: 4_370_000 });
    expect(parseYahooBars({ chart: { result: [{ timestamp: [1], indicators: { quote: [{ close: [null] }] } }] } })).toEqual([]);
  });
  it("rejects Yahoo's silently coarsened monthly history when daily bars were requested", () => {
    const value = { chart: { result: [{ ...chart.chart.result[0], meta: { ...chart.chart.result[0].meta, dataGranularity: "1mo" } }] } };
    expect(parseYahooBars(value, "1d")).toEqual([]);
    value.chart.result[0].meta.dataGranularity = "1d";
    expect(parseYahooBars(value, "1d")).toHaveLength(2);
  });
  it("reads market cap and the next earnings date from the same modules as desktop", () => {
    const value = parseYahooKeyStats({ quoteSummary: { result: [{ summaryDetail: { marketCap: { raw: 597_180_800 } },
      defaultKeyStatistics: { sharesOutstanding: { raw: 149_669_373 } },
      calendarEvents: { earnings: { earningsDate: [{ raw: Date.parse("2026-08-14T20:00Z") / 1000 }, { raw: Date.parse("2026-11-16T20:00Z") / 1000 }] } } }] } }, Date.parse("2026-10-02T20:00Z"));
    expect(value?.marketCap).toBe(597_180_800);
    expect(value?.nextEarningsDate?.toISOString()).toBe("2026-11-16T20:00:00.000Z");
  });
});

describe("shared sidebar metrics", () => {
  const bars = [1, 2, 5, 8, 9].map((volume, index) => ({ time: Date.parse(`2026-09-${21 + index}T13:30Z`), open: 4, high: 4, low: 4, close: 4, volume }));
  it("excludes the partial session during trading and includes it after close", () => {
    expect(averageSidebarVolume(bars, 5, Date.parse("2026-09-25T15:00Z"))).toBeNull();
    expect(averageSidebarVolume(bars, 5, Date.parse("2026-09-25T21:00Z"))).toBe(5);
    expect(averageSidebarVolume(bars, 3, Date.parse("2026-09-25T15:00Z"))).toBe(5);
  });
  it("requires complete windows and never pads missing daily volume with zero", () => {
    expect(averageSidebarVolume([...bars, { ...bars[0], volume: 0 }], 6, Date.parse("2026-09-25T21:00Z"))).toBeNull();
    expect(averageSidebarVolume(bars, 90)).toBeNull();
  });
  it("formats an announced earnings date", () => {
    expect(sidebarEarnings(new Date("2026-10-02T20:00Z"), Date.parse("2026-10-02T15:00Z")))
      .toMatchObject({ dte: "TODAY", date: "Oct 2, 2026", estimated: false });
  });
  it("estimates the next report from past report days when none is announced or it has passed", () => {
    // Q3 reported Nov 12 2026; UAMY's last two Q4 calls were the 3rd Thursday of March.
    const now = Date.parse("2026-11-13T15:00Z");
    expect(sidebarEarnings(null, now)).toMatchObject({ dte: "125 DTE", date: "Est. Mar 18", estimated: true });
    expect(sidebarEarnings(new Date("2026-11-12T20:00Z"), now)).toMatchObject({ date: "Est. Mar 18", estimated: true });
    expect(sidebarEarnings(new Date("nope"), now).estimated).toBe(true);
  });
  it("follows the reporting calendar through the year", () => {
    const next = (iso: string) => estimateNextEarnings(Date.parse(iso)).toISOString().slice(0, 10);
    expect(next("2027-03-19T15:00Z")).toBe("2027-05-13");
    expect(next("2027-05-14T15:00Z")).toBe("2027-08-10");
    expect(next("2027-08-11T15:00Z")).toBe("2027-11-12");
    expect(next("2027-11-13T15:00Z")).toBe("2028-03-16");
    expect(next("2027-03-18T09:00Z")).toBe("2027-03-18");
  });
});
