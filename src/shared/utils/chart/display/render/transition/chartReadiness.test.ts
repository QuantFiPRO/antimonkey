import { describe, expect, it } from "vitest";
import { oneDayChartReady } from "./chartReadiness";
import type { SelectedChartWindow, ChartBar } from "../../../series/chartSeries";

const bar = (time: string): ChartBar => ({ time: Date.parse(time), open: 1, high: 1, low: 1, close: 1, volume: 1 });
const window = (...times: string[]): SelectedChartWindow => ({ resolution: "1m", bars: times.map(bar), stale: false });

describe("1D presentation readiness", () => {
  it("hydrates a current premarket cache but holds yesterday and stale observations until a real refresh", () => {
    const now = Date.parse("2026-10-14T12:00Z");
    expect(oneDayChartReady(window("2026-10-14T11:56Z", "2026-10-14T11:59Z"), now, false)).toBe(true);
    expect(oneDayChartReady(window("2026-10-13T13:30Z", "2026-10-13T19:59Z"), now, true)).toBe(false);
    expect(oneDayChartReady(window("2026-10-14T08:00Z", "2026-10-14T08:01Z"), now, false)).toBe(false);
    expect(oneDayChartReady(window("2026-10-14T08:00Z", "2026-10-14T08:01Z"), now, true)).toBe(true);
  });
  const mondayLive = Date.parse("2026-09-21T15:00:00Z");
  it("holds a live cache that has fallen behind the tape until the 1m refresh lands", () => {
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z", "2026-09-21T13:31:00Z"), mondayLive, false)).toBe(false);
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z", "2026-09-21T13:31:00Z"), mondayLive, true)).toBe(true);
  });
  it("paints a live cache that is only minutes old without waiting", () => {
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z", "2026-09-21T14:57:00Z"), mondayLive, false)).toBe(true);
  });
  it("holds the prior session while today's market is live", () => {
    expect(oneDayChartReady(window("2026-09-18T13:30:00Z", "2026-09-18T19:59:00Z"), mondayLive, false)).toBe(false);
    expect(oneDayChartReady(window("2026-09-18T13:30:00Z", "2026-09-18T13:31:00Z"), mondayLive, true)).toBe(false);
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z", "2026-09-21T13:31:00Z"), mondayLive, true)).toBe(true);
  });
  it("paints a cached session complete through the close immediately after hours", () => {
    const mondayEvening = Date.parse("2026-09-21T23:00:00Z");
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z", "2026-09-21T19:59:00Z"), mondayEvening, false)).toBe(true);
    const fiveMinute: SelectedChartWindow = { resolution: "5m", bars: [bar("2026-09-21T13:30:00Z"), bar("2026-09-21T19:55:00Z")], stale: false };
    expect(oneDayChartReady(fiveMinute, mondayEvening, false)).toBe(true);
  });
  it("never presents a session cut off mid-afternoon as the finished day before refreshing", () => {
    const mondayEvening = Date.parse("2026-09-21T23:00:00Z");
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z", "2026-09-21T18:30:00Z"), mondayEvening, false)).toBe(false);
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z", "2026-09-21T18:30:00Z"), mondayEvening, true)).toBe(true);
  });
  it("accepts the latest completed Friday over the weekend but rejects an ancient seed", () => {
    const saturday = Date.parse("2026-09-19T16:00:00Z");
    expect(oneDayChartReady(window("2026-09-18T13:30:00Z", "2026-09-18T19:59:00Z"), saturday, false)).toBe(true);
    expect(oneDayChartReady(window("2026-09-18T13:30:00Z", "2026-09-18T19:59:00Z"), saturday, true)).toBe(true);
    expect(oneDayChartReady(window("2026-09-10T13:30:00Z", "2026-09-10T19:59:00Z"), saturday, false)).toBe(false);
    expect(oneDayChartReady(window("2026-09-10T13:30:00Z", "2026-09-10T19:59:00Z"), saturday, true)).toBe(false);
  });
  it("treats a known NYSE holiday as a closed session", () => {
    const laborDay = Date.parse("2026-09-07T15:00:00Z");
    expect(oneDayChartReady(window("2026-09-04T13:30:00Z", "2026-09-04T19:59:00Z"), laborDay, true)).toBe(true);
    const laborDayEvening = Date.parse("2026-09-07T23:00:00Z");
    expect(oneDayChartReady(window("2026-09-04T13:30:00Z", "2026-09-04T19:59:00Z"), laborDayEvening, false)).toBe(true);
  });
  it("requires an actual line, never a single daily candle", () => {
    expect(oneDayChartReady(window("2026-09-21T13:30:00Z"), mondayLive, true)).toBe(false);
  });
});
