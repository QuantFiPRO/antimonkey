import { testChartSnapshotRangeSelection } from "./chartSnapshotRangeCases";
import { bar, barAt } from "./chartSeriesTestData";
import { describe,expect,it } from "vitest";
import { sessionSchedule,tradingSegment } from "../../market/sessions/tradingSessions";
import {
emptyChartSnapshot,
mergeChartSnapshots,
mergeChartTier,selectChartWindow
} from "./chartSeries";

const RANGE_COVERAGE_CASES = [
  ["1W", "5m", 7, 5 * 60_000],
  ["1M", "15m", 31, 15 * 60_000],
  ["3M", "1h", 93, 60 * 60_000],
  ["6M", "1h", 186, 60 * 60_000],
  ["9M", "1h", 279, 60 * 60_000],
  ["1Y", "1h", 366, 60 * 60_000],
  ["2Y", "1h", 732, 60 * 60_000],
] as const;

const RANGE_BOUNDARY_CASES = [
  ["post-close", Date.parse("2026-09-23T22:00:00Z")],
  ["weekend", Date.parse("2026-09-20T16:00:00Z")],
] as const;

describe("chart snapshot", () => {
  it("uses one-minute regular observations consistently across the whole week when all sessions are covered", () => {
    const now = Date.parse("2026-10-14T23:00Z"), snapshot = emptyChartSnapshot("UAMY", now);
    const days = ["2026-10-08", "2026-10-09", "2026-10-12", "2026-10-13", "2026-10-14"];
    snapshot.tiers["1m"] = days.flatMap(key => {
      const { pre, open, close } = sessionSchedule(key);
      return [barAt(pre, 8), ...[0, 1, 2].map(minute => barAt(open + minute * 60_000, 9 + minute / 100)), barAt(close + 60_000, 10)];
    });
    snapshot.tiers["5m"] = [bar("2026-10-01T13:30Z", 100), ...days.map(key => barAt(sessionSchedule(key).open, 100))];
    const selected = selectChartWindow(snapshot, "1W", now);
    expect(selected.resolution).toBe("1m"); expect(selected.bars).toHaveLength(15);
    expect(selected.bars.every(bar => tradingSegment(bar.time) === "regular")).toBe(true);
    expect(selected.bars.filter(bar => bar.time < sessionSchedule(days[4]).open)).toHaveLength(12);
    expect(selectChartWindow(snapshot, "1D", now).bars).toHaveLength(5); // pre/post retained on 1D
    snapshot.tiers["1m"] = snapshot.tiers["1m"].filter(bar => bar.time >= sessionSchedule(days[4]).pre);
    expect(selectChartWindow(snapshot, "1W", now).resolution).toBe("5m"); // newest-day cache cannot truncate the week
  });
  it("accepts fine weekly coverage across weekends and holidays without requiring an observation during closures", () => {
    const now = Date.parse("2026-07-05T20:00Z"), snapshot = emptyChartSnapshot("UAMY", now);
    snapshot.tiers["1m"] = ["2026-06-29", "2026-06-30", "2026-07-01", "2026-07-02"].flatMap(key => {
      const { open } = sessionSchedule(key); return [barAt(open, 8), barAt(open + 60_000, 9)];
    });
    snapshot.tiers["5m"] = [bar("2026-06-26T13:30Z", 100), bar("2026-07-02T13:30Z", 100), bar("2026-07-02T13:35Z", 100)];
    expect(selectChartWindow(snapshot, "1W", now).resolution).toBe("1m");
    expect(selectChartWindow(snapshot, "1W", now).bars).toHaveLength(8);
  });
  it("merges by timestamp with incoming data winning", () => {
    expect(mergeChartTier(
      [bar("2026-09-18T14:30:00Z", 10), bar("2026-09-18T14:31:00Z", 11)],
      [bar("2026-09-18T14:31:00Z", 12), bar("2026-09-18T14:32:00Z", 13)],
    ).map((point) => point.close)).toEqual([10, 12, 13]);
  });

  it("lets the fresher snapshot win duplicate timestamps regardless of argument order", () => {
    const older = emptyChartSnapshot("UAMY", 100);
    older.tiers["1m"] = [bar("2026-09-18T14:30:00Z", 10)];
    const newer = emptyChartSnapshot("UAMY", 200);
    newer.tiers["1m"] = [bar("2026-09-18T14:30:00Z", 12)];

    expect(mergeChartSnapshots(older, newer).tiers["1m"][0].close).toBe(12);
    expect(mergeChartSnapshots(newer, older).tiers["1m"][0].close).toBe(12);
  });

  it("deduplicates daily bars by ET session with the fresher source winning", () => {
    const yahoo = emptyChartSnapshot("UAMY", 100);
    yahoo.tiers["1d"] = [bar("2026-09-18T13:30:00Z", 9)];
    const influx = emptyChartSnapshot("UAMY", 200);
    influx.tiers["1d"] = [bar("2026-09-18T04:00:00Z", 10)];

    const merged = mergeChartSnapshots(yahoo, influx);

    expect(merged.tiers["1d"]).toHaveLength(1);
    expect(merged.tiers["1d"][0]).toMatchObject({
      time: Date.parse("2026-09-18T13:30:00Z"),
      close: 10,
    });
  });

  it("selects the approved resolution and uses the finest useful fallback", () => {
    const snapshot = emptyChartSnapshot("UAMY", Date.parse("2026-09-20T12:00:00Z"));
    snapshot.tiers["1m"] = [
      bar("2026-09-18T13:30:00Z", 10),
      bar("2026-09-18T20:00:00Z", 11),
    ];
    snapshot.tiers["1d"] = [
      bar("2026-09-11T13:30:00Z", 8),
      bar("2026-09-18T13:30:00Z", 11),
    ];
    expect(selectChartWindow(snapshot, "1D", Date.parse("2026-09-20T12:00:00Z")).resolution).toBe("1m");
    expect(selectChartWindow(snapshot, "1W", Date.parse("2026-09-20T12:00:00Z")).resolution).toBe("1m");
  });

  it.each(RANGE_BOUNDARY_CASES.flatMap(([boundary, now]) =>
    RANGE_COVERAGE_CASES.map(([range, resolution, days, interval]) =>
      [boundary, now, range, resolution, days, interval] as const,
    ),
  ))(
    "%s selection keeps %s on its preferred %s tier across the closed-market cutoff",
    (_boundary, now, range, resolution, days, interval) => {
      const dayMs = 86_400_000;
      const start = now - days * dayMs;
      const snapshot = emptyChartSnapshot("UAMY", now);
      snapshot.tiers[resolution] = [
        barAt(start - dayMs, 9),
        barAt(start + 2 * dayMs, 10),
        barAt(start + 2 * dayMs + interval, 11),
      ];
      snapshot.tiers["1d"] = [
        barAt(start - dayMs, 8),
        barAt(start + 2 * dayMs, 9),
        barAt(start + 3 * dayMs, 10),
      ];

      const selected = selectChartWindow(snapshot, range, now);

      expect(selected.resolution).toBe(resolution);
      expect(selected.bars).toHaveLength(2);
    },
  );

  it("keeps MAX on the full daily history instead of the 1W fallback window", () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const snapshot = emptyChartSnapshot("UAMY", now);
    snapshot.tiers["1m"] = [
      bar("2026-09-14T13:30:00Z", 10),
      bar("2026-09-18T13:31:00Z", 11),
    ];
    snapshot.tiers["5m"] = [
      bar("2026-09-14T13:30:00Z", 10),
      bar("2026-09-18T13:35:00Z", 11),
    ];
    snapshot.tiers["1d"] = [
      bar("2000-02-24T14:30:00Z", 1),
      bar("2012-06-01T13:30:00Z", 2),
      bar("2026-09-18T13:30:00Z", 11),
    ];

    const max = selectChartWindow(snapshot, "MAX", now);
    const week = selectChartWindow(snapshot, "1W", now);

    expect(max.resolution).toBe("1d");
    expect(max.bars.map((point) => point.close)).toEqual([1, 2, 11]);
    expect(max.bars[0].time).toBe(snapshot.tiers["1d"][0].time);
    expect(week.resolution).toBe("1m");
    expect(week.bars).toHaveLength(2);
    expect(max.bars[0].time).toBeLessThan(week.bars[0].time);
    expect(max.bars.length).toBeGreaterThan(week.bars.length);
  });

  testChartSnapshotRangeSelection();
});
