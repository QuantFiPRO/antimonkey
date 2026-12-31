import { describe, expect, it } from "vitest";
import { emptyChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";
import { dailyPricesFromBars, lastObservedAt, offlineQuoteLabel } from "./dashboardDailyData";

const bar = (iso: string, close: number) => ({ time: Date.parse(iso), open: close, high: close, low: close, close, volume: 1 });
const now = Date.parse("2026-11-10T23:00:00Z");

describe("dashboard daily closes from the local daily tier", () => {
  it("keys sessions by ET date and computes session-over-session change", () => {
    const prices = dailyPricesFromBars([
      bar("2026-11-06T14:30:00Z", 4), bar("2026-11-09T14:30:00Z", 5), bar("2026-11-10T14:30:00Z", 4.5),
    ], now);
    expect(prices).toEqual([
      { date: "2026-11-06", close: 4, pctChange: 0 },
      { date: "2026-11-09", close: 5, pctChange: 25 },
      { date: "2026-11-10", close: 4.5, pctChange: -10 },
    ]);
  });

  it("keeps the InfluxDB query's 1200-day window, one row per session, and skips bad or future bars", () => {
    const prices = dailyPricesFromBars([
      bar("2023-01-03T14:30:00Z", 1), bar("2026-11-09T14:30:00Z", 5), bar("2026-11-09T15:30:00Z", 6),
      bar("2026-11-10T14:30:00Z", 0), bar("2026-11-12T14:30:00Z", 9),
    ], now);
    expect(prices).toEqual([{ date: "2026-11-09", close: 6, pctChange: 0 }]);
  });
});

describe("offline label", () => {
  it("reports the newest observed moment, never later than now", () => {
    const snapshot = emptyChartSnapshot("UAMY", now);
    expect(lastObservedAt(snapshot, now)).toBeNull();
    expect(offlineQuoteLabel(snapshot, now)).toBe("Offline · no data yet");
    snapshot.tiers["1d"] = [bar("2026-11-10T14:30:00Z", 4.5)];
    expect(lastObservedAt(snapshot, now)).toBe(Date.parse("2026-11-10T21:00:00Z"));
    expect(offlineQuoteLabel(snapshot, now)).toBe("Offline · Nov 10, 4:00 PM");
    snapshot.tiers["1m"] = [bar("2026-11-10T22:58:00Z", 4.6)];
    expect(offlineQuoteLabel(snapshot, now)).toBe("Offline · Nov 10, 5:59 PM");
    const midSession = Date.parse("2026-11-10T16:00:00Z");
    snapshot.tiers["1m"] = [];
    expect(lastObservedAt(snapshot, midSession)).toBe(midSession);
  });
});
