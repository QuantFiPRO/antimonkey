import { describe, it, expect } from "vitest";
import {
  applySplitAdjustments,
  assessDataQuality,
  computeDailyReturns,
  detectSuspectSplits,
  enrichRows,
  expectedLatestSession,
  mergeDailyBars,
  rankRows,
  summarize,
  trailingRangePosition,
  withRollingVolume,
} from "../historical";

import { bar } from "../series/historicalFixtures";

describe("expectedLatestSession", () => {
  it("treats today as incomplete before the 16:00 ET close", () => {
    // 14:00 ET Wednesday 2026-08-12
    expect(expectedLatestSession(new Date("2026-08-12T18:00:00Z"))).toBe("2026-08-11");
  });

  it("counts today once the close has passed", () => {
    // 16:30 ET Wednesday 2026-08-12
    expect(expectedLatestSession(new Date("2026-08-12T20:30:00Z"))).toBe("2026-08-12");
  });

  it("rolls back to Friday over the weekend", () => {
    // Saturday 2026-08-15 and Sunday 2026-08-16 both expect Friday the 14th.
    expect(expectedLatestSession(new Date("2026-08-15T18:00:00Z"))).toBe("2026-08-14");
    expect(expectedLatestSession(new Date("2026-08-16T18:00:00Z"))).toBe("2026-08-14");
  });

  it("rolls back to Friday on a Monday morning", () => {
    expect(expectedLatestSession(new Date("2026-08-17T13:00:00Z"))).toBe("2026-08-14");
  });
});

describe("assessDataQuality", () => {
  const series = [
    bar("2026-08-05", 6.1),
    bar("2026-08-06", 6.21),
    bar("2026-08-07", 6.85),
    bar("2026-08-10", 6.67),
    bar("2026-08-11", 6.58),
  ];

  it("reports coverage bounds and session count", () => {
    const q = assessDataQuality(series, new Date("2026-08-11T21:00:00Z"));
    expect(q.firstDate).toBe("2026-08-05");
    expect(q.lastDate).toBe("2026-08-11");
    expect(q.sessionCount).toBe(5);
  });

  it("is not stale mid-session on the day after the last bar", () => {
    // 14:00 ET Wednesday: Wednesday's bar does not exist yet, and should not.
    const q = assessDataQuality(series, new Date("2026-08-12T18:00:00Z"));
    expect(q.tradingDaysBehind).toBe(0);
    expect(q.isStale).toBe(false);
  });

  it("is one day behind — but not yet stale — right after a missed close", () => {
    // 16:30 ET Wednesday: Wednesday's bar should exist. One day behind reads as
    // a possible exchange holiday, not an outage.
    const q = assessDataQuality(series, new Date("2026-08-12T20:30:00Z"));
    expect(q.tradingDaysBehind).toBe(1);
    expect(q.isStale).toBe(false);
  });

  it("flags staleness once two or more sessions are missed", () => {
    const q = assessDataQuality(series, new Date("2026-08-13T20:30:00Z"));
    expect(q.tradingDaysBehind).toBe(2);
    expect(q.isStale).toBe(true);
  });

  it("does not count weekends toward staleness", () => {
    // Last bar Friday 2026-08-14, checked Sunday — nothing has been missed.
    const q = assessDataQuality([bar("2026-08-14", 6)], new Date("2026-08-16T18:00:00Z"));
    expect(q.tradingDaysBehind).toBe(0);
    expect(q.isStale).toBe(false);
  });

  it("treats an empty series as stale", () => {
    const q = assessDataQuality([], new Date("2026-08-12T20:30:00Z"));
    expect(q.sessionCount).toBe(0);
    expect(q.isStale).toBe(true);
  });

  it("ignores weekends when looking for gaps", () => {
    const q = assessDataQuality(series, new Date("2026-08-11T21:00:00Z"));
    expect(q.gaps).toEqual([]);
  });

  it("ignores a single missing weekday, which is usually a holiday", () => {
    const withHoliday = [bar("2026-07-02", 6), bar("2026-07-06", 6.1)]; // July 3rd observed
    const q = assessDataQuality(withHoliday, new Date("2026-07-06T21:00:00Z"));
    expect(q.gaps).toEqual([]);
  });

  it("reports a multi-day hole in the series", () => {
    const withGap = [bar("2026-06-01", 6), bar("2026-06-05", 6.2)];
    const q = assessDataQuality(withGap, new Date("2026-06-05T21:00:00Z"));
    expect(q.gaps).toHaveLength(1);
    expect(q.gaps[0]).toMatchObject({ start: "2026-06-02", end: "2026-06-04", weekdays: 3 });
    expect(q.gaps[0].knownClosure).toBeNull();
  });

  it("labels the 9/11 shutdown as a market closure, not missing data", () => {
    const around911 = [bar("2001-09-10", 0.3), bar("2001-09-17", 0.28)];
    const q = assessDataQuality(around911, new Date("2001-09-17T21:00:00Z"));
    expect(q.gaps).toHaveLength(1);
    expect(q.gaps[0]).toMatchObject({ start: "2001-09-11", end: "2001-09-14" });
    expect(q.gaps[0].knownClosure).toBe("September 11 attacks");
  });

  it("labels the Ford day-of-mourning closure", () => {
    // 2007-01-01 New Year's Day + 2007-01-02 national day of mourning: the NYSE
    // was shut both sessions, so neither InfluxDB nor Yahoo has a bar.
    const aroundFord = [bar("2006-12-29", 1.2), bar("2007-01-03", 1.25)];
    const q = assessDataQuality(aroundFord, new Date("2007-01-03T21:00:00Z"));
    expect(q.gaps).toHaveLength(1);
    expect(q.gaps[0].knownClosure).toBe("New Year's Day + Ford day of mourning");
  });

  it("carries suspected splits through to the report", () => {
    const q = assessDataQuality(series, new Date("2026-08-11T21:00:00Z"), {
      suspectSplitDates: ["2026-08-07"],
    });
    expect(q.suspectSplitDates).toEqual(["2026-08-07"]);
  });
});

describe("end-to-end pipeline", () => {
  it("ranks a live in-progress session against stored history", () => {
    const stored = [bar("2026-08-10", 6.67), bar("2026-08-11", 6.58)];
    const live = [bar("2026-08-12", 4.9285, 25_091_000)];

    const merged = mergeDailyBars(stored, live);
    const adjusted = applySplitAdjustments(merged, []);
    const rows = computeDailyReturns(adjusted, detectSuspectSplits(adjusted));
    const summary = summarize(rows, "2026-08-12");

    expect(summary.current!.pctChange).toBeCloseTo(-25.099, 3);
    expect(summary.currentDirection).toBe("declines");
    expect(summary.currentRank).toBe(1);
    expect(rankRows(rows, "declines")[0].date).toBe("2026-08-12");
    expect(rows[rows.length - 1].dollarVolume).toBeCloseTo(4.9285 * 25_091_000, 2);
  });
});

describe("trailingRangePosition", () => {
  const hl = (close: number, high = close, low = close) => ({ close, high, low });

  it("places each close between the window's low and high, the session included", () => {
    const out = trailingRangePosition([hl(10, 12, 8), hl(11), hl(9)], 252);
    expect(out[0]).toEqual({ position: 0.5, low: 8, high: 12 });
    expect(out[2]?.position).toBeCloseTo(0.25);
  });

  it("forgets extremes once they slide out of the window", () => {
    const bars = [hl(100), hl(10), hl(12), hl(11)];
    const out = trailingRangePosition(bars, 3);
    // Window for the last bar is [10, 12, 11]: the 100 has aged out.
    expect(out[3]).toEqual({ position: 0.5, low: 10, high: 12 });
  });

  it("is null when the window has no range, and ignores missing highs/lows", () => {
    expect(trailingRangePosition([hl(5), hl(5)], 252)).toEqual([null, null]);
    const out = trailingRangePosition([{ close: 4, high: 0, low: 0 }, hl(6)], 252);
    expect(out[1]).toEqual({ position: 1, low: 4, high: 6 });
  });

  it("rides along on enrichRows", () => {
    const rows = enrichRows(withRollingVolume(computeDailyReturns([
      bar("2026-01-02", 10),
      bar("2026-01-05", 20),
      bar("2026-01-06", 15),
    ])));
    // Returns start at the second bar: 20 alone has no range, then 15 sits at its low.
    expect(rows.map((r) => r.range52w?.position)).toEqual([undefined, 0]);
  });
});
