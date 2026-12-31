import { describe,it,expect } from "vitest";
import { computeDailyReturns,filterByWindow,rankRows,summarize } from "../historical";
import { bar } from "../series/historicalFixtures";

describe("rankRows", () => {
  const rows = computeDailyReturns([
    bar("2026-01-02", 100),
    bar("2026-01-05", 90), // -10%
    bar("2026-01-06", 99), // +10%
    bar("2026-01-07", 74.25), // -25%
    bar("2026-01-08", 89.1), // +20%
  ]);

  it("ranks declines most-negative first and excludes gains", () => {
    const ranked = rankRows(rows, "declines");
    expect(ranked.map((r) => r.date)).toEqual(["2026-01-07", "2026-01-05"]);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].rank).toBe(2);
  });

  it("ranks gains most-positive first and excludes declines", () => {
    const ranked = rankRows(rows, "gains");
    expect(ranked.map((r) => r.date)).toEqual(["2026-01-08", "2026-01-06"]);
    expect(ranked[0].rank).toBe(1);
  });

  it("ranks all days by absolute magnitude", () => {
    const ranked = rankRows(rows, "all");
    expect(ranked.map((r) => r.date)).toEqual([
      "2026-01-07", // -25
      "2026-01-08", // +20
      "2026-01-06", // +10 — ties with -10 on magnitude, newer session ranks first
      "2026-01-05", // -10
    ]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3, 3]);
  });

  it("gives identical moves the same rank", () => {
    const tied = computeDailyReturns([
      bar("2026-01-02", 100),
      bar("2026-01-05", 90),
      bar("2026-01-06", 81),
      bar("2026-01-07", 60.75),
    ]);
    const ranked = rankRows(tied, "declines");
    expect(ranked.map((r) => r.pctChange.toFixed(2))).toEqual(["-25.00", "-10.00", "-10.00"]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 2]);
  });

  it("breaks ties by newest session first", () => {
    const tied = computeDailyReturns([
      bar("2026-01-02", 100),
      bar("2026-01-05", 90),
      bar("2026-01-06", 81),
    ]);
    expect(rankRows(tied, "declines").map((r) => r.date)).toEqual(["2026-01-06", "2026-01-05"]);
  });

  it("returns an empty list when no session matches the direction", () => {
    const onlyUp = computeDailyReturns([bar("2026-01-02", 100), bar("2026-01-05", 110)]);
    expect(rankRows(onlyUp, "declines")).toEqual([]);
  });
});

describe("filterByWindow", () => {
  const rows = computeDailyReturns([
    bar("2014-06-02", 10),
    bar("2017-06-02", 11),
    bar("2022-06-02", 12),
    bar("2026-06-02", 13),
    bar("2026-08-12", 14),
  ]);

  it("keeps everything for ALL", () => {
    expect(filterByWindow(rows, "ALL", "2026-08-12")).toHaveLength(rows.length);
  });

  it("trims to trailing 1Y / 5Y / 10Y windows", () => {
    expect(filterByWindow(rows, "1Y", "2026-08-12").map((r) => r.date)).toEqual([
      "2026-06-02",
      "2026-08-12",
    ]);
    expect(filterByWindow(rows, "5Y", "2026-08-12").map((r) => r.date)).toEqual([
      "2022-06-02",
      "2026-06-02",
      "2026-08-12",
    ]);
    expect(filterByWindow(rows, "10Y", "2026-08-12").map((r) => r.date)).toEqual([
      "2017-06-02",
      "2022-06-02",
      "2026-06-02",
      "2026-08-12",
    ]);
  });

  it("always retains the latest session", () => {
    for (const w of ["1Y", "5Y", "10Y", "ALL"] as const) {
      expect(filterByWindow(rows, w, "2026-08-12").some((r) => r.date === "2026-08-12")).toBe(true);
    }
  });
});

describe("summarize", () => {
  const rows = computeDailyReturns([
    bar("2026-01-02", 100),
    bar("2026-01-05", 90), // -10%
    bar("2026-01-06", 108), // +20%
    bar("2026-01-07", 81), // -25%
    bar("2026-01-08", 72.9), // -10%
  ]);

  it("reports the worst and best sessions across all history", () => {
    const s = summarize(rows, "2026-01-08");
    expect(s.worstDay!.date).toBe("2026-01-07");
    expect(s.worstDay!.pctChange).toBeCloseTo(-25, 10);
    expect(s.bestDay!.date).toBe("2026-01-06");
    expect(s.bestDay!.pctChange).toBeCloseTo(20, 10);
  });

  it("ranks the current day among same-direction sessions", () => {
    const s = summarize(rows, "2026-01-08");
    expect(s.currentDirection).toBe("declines");
    expect(s.current!.pctChange).toBeCloseTo(-10, 10);
    // -25 ranks 1st; -10 and -10 tie at 2nd, out of 3 down sessions.
    expect(s.currentRank).toBe(2);
    expect(s.currentRankPool).toBe(3);
  });

  it("ranks an up day against gains instead", () => {
    const s = summarize(rows, "2026-01-06");
    expect(s.currentDirection).toBe("gains");
    expect(s.currentRank).toBe(1);
    expect(s.currentRankPool).toBe(1);
  });

  it("reports no rank when the latest session is missing or flat", () => {
    expect(summarize(rows, "2026-02-01").current).toBeNull();
    expect(summarize(rows, "2026-02-01").currentRank).toBeNull();
    const flat = computeDailyReturns([bar("2026-01-02", 100), bar("2026-01-05", 100)]);
    expect(summarize(flat, "2026-01-05").currentRank).toBeNull();
  });

  it("handles an empty series", () => {
    const s = summarize([], "2026-01-05");
    expect(s.worstDay).toBeNull();
    expect(s.bestDay).toBeNull();
    expect(s.totalSessions).toBe(0);
  });
});
