import { describe, expect, it } from "vitest";
import { applyOhlcRepairs, resolveMarketCaps, sharesInForce, validateHistoricalBackfill, type PersistedCapRow } from "./historicalMarketCap";
import { applySplitAdjustments, computeDailyReturns, detectSuspectSplits, enrichRows, withRollingVolume } from "../historical";
import { bar } from "./historicalFixtures";

const dates = ["2026-03-30", "2026-03-31", "2026-04-01"];
const bars = dates.map((date, index) => bar(date, 10 + index));

describe("shares in force", () => {
  it("carries the latest observation forward and never borrows a future count", () => {
    const counts = sharesInForce(dates, [{ date: "2026-04-01", shares: 120 }, { date: "2026-03-31", shares: 100 }]);
    expect(counts).toEqual([null, { shares: 100, date: "2026-03-31" }, { shares: 120, date: "2026-04-01" }]);
  });
  it("multiplies a pre-split count through each split effective on or before the session", () => {
    const splits = [{ date: "2026-04-01", numerator: 2, denominator: 1 }];
    const counts = sharesInForce(dates, [{ date: "2026-03-01", shares: 100 }, { date: "2026-04-01", shares: 205 }], splits);
    expect(counts.map(count => count?.shares)).toEqual([100, 100, 205]);
    expect(sharesInForce(["2026-04-02"], [{ date: "2026-03-01", shares: 100 }], splits)[0]?.shares).toBe(200);
  });
});

describe("resolving market caps", () => {
  const observations = [{ date: "2026-03-01", shares: 100 }];
  it("multiplies the raw close by the shares in force and chains the daily change", () => {
    const caps = resolveMarketCaps(bars, { observations });
    expect(caps.map(cap => cap.marketCap)).toEqual([1000, 1100, 1200]);
    expect(caps.map(cap => cap.marketCapChange)).toEqual([null, 100, 100]);
    expect(resolveMarketCaps(bars, { observations: [] }).every(cap => cap.marketCap === null)).toBe(true);
  });
  it("keeps the estimate continuous across a split: the raw close halves as the share count doubles", () => {
    const raw = [bar("2026-03-30", 10), bar("2026-03-31", 5.1)];
    const caps = resolveMarketCaps(raw, { observations, splits: [{ date: "2026-03-31", numerator: 2, denominator: 1 }] });
    expect(caps.map(cap => cap.marketCap)).toEqual([1000, 1020]);
    expect(caps[1]).toMatchObject({ shares: 200, sharesDate: "2026-03-01", marketCapChange: 20 });
  });
  it("reads persisted sessions, tolerating float32 noise, and computes anything newer or revised", () => {
    const persisted: PersistedCapRow[] = [["2026-03-30", 10, 90, "2026-02-27", 900, null], ["2026-03-31", 11, 90, "2026-02-27", 990, 90]];
    const live = [bar("2026-03-30", 10.000000019073486), bar("2026-03-31", 11.5), bar("2026-04-01", 12)];
    const caps = resolveMarketCaps(live, { observations, persisted });
    expect(caps.map(cap => [cap.marketCap, cap.marketCapChange, cap.sharesDate])).toEqual([
      [900, null, "2026-02-27"], [1150, 250, "2026-03-01"], [1200, 50, "2026-03-01"],
    ]);
  });
  it("withholds a possible unreported split only where the backfill has no verified session", () => {
    const persisted: PersistedCapRow[] = [["2026-03-31", 11, 100, "2026-03-01", 1100, 100]];
    const caps = resolveMarketCaps(bars, { observations, persisted, suspectDates: new Set(["2026-03-31", "2026-04-01"]) });
    expect(caps.map(cap => cap.marketCap)).toEqual([1000, 1100, null]);
  });
});

describe("recovered intraday ranges", () => {
  const repairs = [{ date: "2026-03-31", high: 11.0041, low: 10.9962, close: 11.0012 }];
  it("restores the range only to a still-flat bar whose close agrees to the cent", () => {
    const [, repaired] = applyOhlcRepairs(bars, repairs);
    expect(repaired).toMatchObject({ high: 11.0041, low: 10.9962, close: 11 });
    expect(applyOhlcRepairs([{ ...bars[1], high: 11.2 }], repairs)[0].high).toBe(11.2);
    expect(applyOhlcRepairs([{ ...bars[1], close: 11.02, high: 11.02, low: 11.02 }], repairs)[0].low).toBe(11.02);
  });
  it("restores a sourced trade on a zero-volume carried bar, keeping the stored close", () => {
    const carried = { ...bar("2026-03-31", 0.71, 0), date: "2005-03-04" };
    const traded = { date: "2005-03-04", high: 0.71, low: 0.65, close: 0.7, volume: 44000 };
    expect(applyOhlcRepairs([carried], [traded])[0]).toMatchObject({ high: 0.71, low: 0.65, close: 0.71, volume: 44000 });
    expect(applyOhlcRepairs([{ ...carried, volume: 500 }], [traded])[0]).toMatchObject({ high: 0.71, volume: 500 });
    expect(applyOhlcRepairs([{ ...carried, close: 0.9, high: 0.9, low: 0.9 }], [traded])[0].low).toBe(0.9);
  });
  it("turns a collapsed range into the existing formula's value and keeps no-trade sessions unavailable", () => {
    const series = [bar("2026-03-30", 11), ...applyOhlcRepairs([bars[1]], repairs), bar("2026-04-01", 11, 0), bar("2026-04-02", 11)];
    const rows = enrichRows(withRollingVolume(computeDailyReturns(applySplitAdjustments(series, []), detectSuspectSplits(series))));
    expect(rows.map(row => row.rangePct === null ? null : Number(row.rangePct.toFixed(4)))).toEqual([0.0718, null, 0]);
  });
});

describe("persisted backfill validation", () => {
  const file = { symbol: "UAMY", caps: [["2026-03-31", 11, 100, "2026-03-01", 1100, null]], ohlcRepairs: [], rangeNotes: [{ date: "2015-11-27", note: "odd lots" }] };
  it("accepts only the requested symbol with well-formed rows", () => {
    expect(validateHistoricalBackfill(file, "UAMY")?.rangeNotes).toHaveLength(1);
    expect(validateHistoricalBackfill(file, "MSFT")).toBeNull();
    expect(validateHistoricalBackfill({ ...file, caps: [["2026-03-31", "11"]] }, "UAMY")).toBeNull();
    expect(validateHistoricalBackfill({ ...file, ohlcRepairs: [{ date: "2005-03-04", high: 1, low: 0.5, close: 0.7, volume: 0 }] }, "UAMY")).toBeNull();
    expect(validateHistoricalBackfill({ ...file, rangeNotes: undefined }, "UAMY")).toBeNull();
  });
});
