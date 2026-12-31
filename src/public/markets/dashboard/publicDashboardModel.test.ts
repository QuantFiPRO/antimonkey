import { describe, expect, it } from "vitest";
import { emptyChartSnapshot, selectChartWindow, type ChartBar } from "../../../shared/utils/chart/series/chartSeries";
import {
  asOfLabel,
  averageDailyVolume,
  opexMarkersBetween,
  sessionVwap,
  snapshotAsOf,
  snapshotQuote,
} from "./publicDashboardModel";

const bar = (time: number, close: number, volume = 1000): ChartBar => ({
  time, open: close, high: close + 1, low: close - 1, close, volume,
});

const MIN = 60_000;
// 2026-09-17 and 2026-09-18 regular sessions (EDT = UTC-4).
const OPEN_17 = Date.parse("2026-09-17T13:30:00Z");
const OPEN_18 = Date.parse("2026-09-18T13:30:00Z");
const GENERATED = Date.parse("2026-09-20T21:00:00Z");

function snapshot() {
  const s = emptyChartSnapshot("UAMY", GENERATED);
  s.tiers["1d"] = [bar(OPEN_17, 10, 500), bar(OPEN_18, 11, 700)];
  s.tiers["1m"] = [
    bar(OPEN_18, 10.5), bar(OPEN_18 + MIN, 10.6), bar(OPEN_18 + 2 * MIN, 11),
  ];
  return s;
}

describe("public dashboard model", () => {
  it("uses the newest bar, not the generation time, as the clock", () => {
    const s = snapshot();
    expect(snapshotAsOf(s)).toBe(OPEN_18 + 2 * MIN);
    expect(snapshotAsOf(emptyChartSnapshot("UAMY", GENERATED))).toBe(GENERATED);
    expect(asOfLabel(snapshotAsOf(s))).toBe("Sep 18");
  });

  it("keeps the 1D window non-empty when the clock is the as-of instant", () => {
    const s = snapshot();
    expect(selectChartWindow(s, "1D", snapshotAsOf(s)).bars).toHaveLength(3);
  });

  it("derives price, session change and volume from the snapshot", () => {
    const quote = snapshotQuote(snapshot());
    expect(quote?.price).toBe(11);
    expect(quote?.changePercent).toBeCloseTo(10);
    expect(quote?.volume).toBe(700);
    expect(snapshotQuote(emptyChartSnapshot("UAMY", GENERATED))).toBeNull();
  });

  it("averages the last N daily volumes", () => {
    const s = snapshot();
    expect(averageDailyVolume(s, 2)).toBe(600);
    expect(averageDailyVolume(s, 5)).toBeNull();
  });

  it("uses the daily session figures and finest available intraday bars for VWAP", () => {
    const quote = snapshotQuote(snapshot());
    expect(quote).toMatchObject({ open: 11, previousClose: 10, low: 10, high: 12 });
    expect(quote?.vwap).toBeCloseTo(10.7);
  });

  it("derives intraday OHLC without substituting yesterday's daily figures", () => {
    const s = snapshot();
    s.tiers["1d"] = s.tiers["1d"].slice(0, 1);
    expect(snapshotQuote(s)).toMatchObject({ price: 11, open: 10.5, low: 9.5, high: 12, previousClose: 10, volume: null });
    s.tiers["1m"] = [];
    expect(snapshotQuote(s)?.vwap).toBeNull();
  });

  it("uses exactly the trailing 90 sessions and leaves the average unavailable without 90", () => {
    const s = snapshot();
    s.tiers["1d"] = Array.from({ length: 91 }, (_, index) => bar(OPEN_17 + index * 86_400_000, 10, (index + 1) * 100));
    expect(averageDailyVolume(s, 90)).toBe(4650);
    s.tiers["1d"] = s.tiers["1d"].slice(-89);
    expect(averageDailyVolume(s, 90)).toBeNull();
  });

  it("builds a cumulative session VWAP", () => {
    const vwap = sessionVwap([bar(OPEN_18, 10, 100), bar(OPEN_18 + MIN, 12, 100)]);
    expect(vwap).toHaveLength(2);
    expect(vwap[1].y).toBeCloseTo(11);
  });

  it("marks third Fridays", () => {
    const markers = opexMarkersBetween(Date.parse("2026-09-01T12:00:00"), Date.parse("2026-10-31T12:00:00"));
    expect(markers.map((marker) => marker.label)).toEqual(["SEP", "OCT"]);
    expect(new Date(markers[0].x).getDate()).toBe(18);
  });
});
