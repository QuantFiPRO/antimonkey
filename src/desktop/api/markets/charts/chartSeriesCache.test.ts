import { describe,expect,it,vi } from "vitest";
import { CHART_RESOLUTIONS,emptyChartSnapshot,selectChartWindow } from "../../../../shared/utils/chart/series/chartSeries";
import {
acceptChartRefreshSnapshot,
chartRefreshResolutionsDue,
chartPollingResolutions,
refreshChartSnapshot,
type ChartRefreshFetchers,
} from "./chartSeriesCache";

const empty = async () => [];



describe("chart snapshot refresh", () => {
  it("retains all refreshed minute sessions in the cache and replaces old synthetic observations per session", async () => {
    const now = Date.parse("2026-10-14T23:00Z"), base = emptyChartSnapshot("UAMY", now - 60_000);
    const days = ["2026-10-08", "2026-10-09", "2026-10-12", "2026-10-13", "2026-10-14"];
    const tape = days.flatMap(day => ["13:30", "13:32"].map(clock => ({ time: `${day}T${clock}Z`, price: 8, volume: 100 })));
    base.tiers["1m"] = [{ time: Date.parse("2026-10-08T13:31Z"), open: 7, high: 7, low: 7, close: 7, volume: 0 }];
    const result = await refreshChartSnapshot(base, "UAMY", { intraday1m: async () => tape, bars5m: empty, bars15m: empty, bars1h: empty, daily: empty }, now, ["1m"]);
    expect(result.snapshot.observedOneMinuteSessions).toEqual(days);
    expect(result.snapshot.tiers["1m"]).toHaveLength(10);
    expect(result.snapshot.tiers["1m"].some(bar => bar.time === base.tiers["1m"][0].time)).toBe(false);
    expect(selectChartWindow(result.snapshot, "1W", now).bars).toHaveLength(10);
    expect(selectChartWindow(result.snapshot, "1D", now).bars).toHaveLength(2);
  });
  it("polls only changing tiers during extended hours and captures the completed regular tape once", () => {
    const due = [...CHART_RESOLUTIONS];
    expect(chartPollingResolutions(due, "premarket", null)).toEqual(["1m", "1d"]);
    expect(chartPollingResolutions(due, "regular", "premarket")).toEqual(due);
    expect(chartPollingResolutions(["1m"], "afterhours", "regular")).toEqual(due);
    expect(chartPollingResolutions(due, "afterhours", "afterhours")).toEqual(["1m", "1d"]);
    expect(chartPollingResolutions(due, "overnight", "afterhours")).toEqual(["1m", "1d"]);
  });
  it("preserves the intraday source's candle open and wick extrema", async () => {
    const now = Date.parse("2026-10-02T15:00:00Z");
    const result = await refreshChartSnapshot(emptyChartSnapshot("UAMY", now), "UAMY", {
      intraday1m: async () => [{ time: "2026-10-02T14:30:00Z", price: 4.12, open: 4.1, high: 4.14, low: 4.08, volume: 150 }],
      bars5m: empty, bars15m: empty, bars1h: empty, daily: empty,
    }, now, ["1m"]);
    expect(result.snapshot.tiers["1m"]).toEqual([{ time: Date.parse("2026-10-02T14:30:00Z"), close: 4.12, open: 4.1, high: 4.14, low: 4.08, volume: 150 }]);
  });
  it("keeps cached tiers when one source fails and merges successful tiers", async () => {
    const now = Date.parse("2026-09-20T12:00:00Z");
    const base = emptyChartSnapshot("UAMY", now - 10_000);
    base.tiers["1d"] = [{ time: now - 86_400_000, open: 9, high: 9, low: 9, close: 9, volume: 1 }];
    const fetchers: ChartRefreshFetchers = {
      intraday1m: async () => { throw new Error("offline"); },
      bars5m: empty,
      bars15m: empty,
      bars1h: empty,
      daily: vi.fn(async () => [{ time: new Date(now).toISOString(), open: 10, high: 10, low: 10, close: 10, volume: 2 }]),
    };
    const result = await refreshChartSnapshot(base, "UAMY", fetchers, now);
    // Only the bars after the newest held session are requested.
    expect(fetchers.daily).toHaveBeenCalledWith("UAMY", now - 86_400_000);
    expect(result.snapshot.tiers["1d"].map((bar) => bar.close)).toEqual([9, 10]);
    expect(result.errors).toHaveProperty("1m");
    expect(result.snapshot.generatedAt).toBe(now);
  });

  it("does not advance freshness when every source fails", async () => {
    const now = 2_000;
    const base = emptyChartSnapshot("UAMY", 1_000);
    const fail = async () => { throw new Error("offline"); };
    const result = await refreshChartSnapshot(base, "UAMY", {
      intraday1m: fail, bars5m: fail, bars15m: fail, bars1h: fail, daily: fail,
    }, now);
    expect(result.snapshot.generatedAt).toBe(1_000);
    expect(Object.keys(result.errors)).toHaveLength(5);
  });

  it("fetches only selected tiers concurrently and preserves selected errors", async () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const calls: string[] = [];
    let fiveMinuteStarted = false;
    const unselected = async () => {
      throw new Error("unselected fetcher called");
    };
    const fetchers: ChartRefreshFetchers = {
      intraday1m: async () => {
        calls.push("1m");
        await Promise.resolve();
        if (!fiveMinuteStarted) throw new Error("fetchers ran sequentially");
        return [{
          time: "2026-09-18T13:30:00Z",
          price: 10,
          volume: 1,
        }];
      },
      bars5m: async () => {
        calls.push("5m");
        fiveMinuteStarted = true;
        throw new Error("5m unavailable");
      },
      bars15m: unselected,
      bars1h: unselected,
      daily: unselected,
    };

    const result = await refreshChartSnapshot(
      emptyChartSnapshot("UAMY", now - 10_000),
      "UAMY",
      fetchers,
      now,
      ["1m", "5m"],
    );

    expect(calls.sort()).toEqual(["1m", "5m"]);
    expect(result.snapshot.tiers["1m"]).toHaveLength(1);
    expect(result.snapshot.generatedAt).toBe(now);
    expect(result.errors["5m"]?.message).toBe("5m unavailable");
    expect(Object.keys(result.errors)).toEqual(["5m"]);
  });

  it("uses the poll cadence for minute, five-minute, and hourly tiers", () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const minuteAgo = now - 60_000;
    const recent = {
      "1m": minuteAgo,
      "5m": minuteAgo,
      "15m": minuteAgo,
      "1h": minuteAgo,
      "1d": minuteAgo,
    };

    expect(chartRefreshResolutionsDue(recent, now)).toEqual(["1m"]);
    expect(chartRefreshResolutionsDue({
      ...recent,
      "5m": now - 5 * 60_000,
      "15m": now - 5 * 60_000,
    }, now)).toEqual(["1m", "5m", "15m"]);
    expect(chartRefreshResolutionsDue({
      ...recent,
      "1h": now - 60 * 60_000,
      "1d": now - 60 * 60_000,
    }, now)).toEqual(["1m", "1h", "1d"]);
    expect(chartRefreshResolutionsDue({}, now)).toEqual(["1m", "5m", "15m", "1h", "1d"]);
  });

  it("prunes current state again after accepting a refreshed snapshot", () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const current = emptyChartSnapshot("UAMY", now - 10_000);
    current.tiers["1m"] = [{
      time: now - 8 * 86_400_000,
      open: 9,
      high: 9,
      low: 9,
      close: 9,
      volume: 1,
    }];
    const refreshed = emptyChartSnapshot("UAMY", now);

    expect(acceptChartRefreshSnapshot(current, refreshed, now).tiers["1m"]).toEqual([]);
  });

  it("canonicalizes refreshed daily rows to the ET session and replaces cached data", async () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const base = emptyChartSnapshot("UAMY", now - 10_000);
    base.tiers["1d"] = [{
      time: Date.parse("2026-09-18T13:30:00Z"),
      open: 9,
      high: 9,
      low: 9,
      close: 9,
      volume: 1,
    }];
    const fetchers: ChartRefreshFetchers = {
      intraday1m: empty,
      bars5m: empty,
      bars15m: empty,
      bars1h: empty,
      daily: async () => [{
        time: "2026-09-18T04:00:00Z",
        open: 10,
        high: 10,
        low: 10,
        close: 10,
        volume: 2,
      }],
    };

    const result = await refreshChartSnapshot(base, "UAMY", fetchers, now, ["1d"]);

    expect(result.snapshot.tiers["1d"]).toEqual([{
      time: Date.parse("2026-09-18T13:30:00Z"),
      open: 10,
      high: 10,
      low: 10,
      close: 10,
      volume: 2,
    }]);
  });

  it("drops non-finite normalized source timestamps before merging", async () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const fetchers: ChartRefreshFetchers = {
      intraday1m: empty,
      bars5m: async () => [
        { time: "not-a-time", open: 9, high: 9, low: 9, close: 9, volume: 1 },
        { time: "2026-09-18T13:30:00Z", open: 10, high: 10, low: 10, close: 10, volume: 2 },
      ],
      bars15m: empty,
      bars1h: empty,
      daily: empty,
    };

    const result = await refreshChartSnapshot(
      emptyChartSnapshot("UAMY", now - 10_000),
      "UAMY",
      fetchers,
      now,
      ["5m"],
    );

    expect(result.snapshot.tiers["5m"]).toHaveLength(1);
    expect(result.snapshot.tiers["5m"].every((point) => Number.isFinite(point.time))).toBe(true);
  });
});
