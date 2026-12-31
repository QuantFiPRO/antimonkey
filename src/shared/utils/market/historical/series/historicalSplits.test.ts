import { describe,it,expect } from "vitest";
import { applySplitAdjustments,computeDailyReturns,detectSuspectSplits,rankRows,summarize,withRollingVolume } from "../historical";
import { bar } from "./historicalFixtures";

describe("split handling", () => {
  // A 2:1 split with only the recent window rewritten: history stays pre-split,
  // so the raw series shows a fabricated -50% on the effective date.
  const unadjusted = [
    bar("2026-03-02", 20),
    bar("2026-03-03", 20),
    bar("2026-03-04", 10), // split effective — price halves, nothing actually happened
    bar("2026-03-05", 10.2),
  ];

  it("shows a fake -50% move before adjustment", () => {
    const rows = computeDailyReturns(unadjusted);
    expect(rows.find((r) => r.date === "2026-03-04")!.pctChange).toBeCloseTo(-50, 10);
  });

  it("removes the artifact once the split is applied", () => {
    const adjusted = applySplitAdjustments(unadjusted, [
      { date: "2026-03-04", numerator: 2, denominator: 1 },
    ]);
    const rows = computeDailyReturns(adjusted);
    expect(rows.find((r) => r.date === "2026-03-04")!.pctChange).toBeCloseTo(0, 10);
    expect(rows.find((r) => r.date === "2026-03-05")!.pctChange).toBeCloseTo(2, 10);
  });

  it("back-adjusts pre-split prices and scales pre-split volume", () => {
    const adjusted = applySplitAdjustments([bar("2026-03-03", 20, 1_000)], [
      { date: "2026-03-04", numerator: 2, denominator: 1 },
    ]);
    expect(adjusted[0].close).toBe(10);
    expect(adjusted[0].volume).toBe(2_000);
  });

  it("leaves bars on or after the effective date untouched", () => {
    const adjusted = applySplitAdjustments([bar("2026-03-04", 10, 500)], [
      { date: "2026-03-04", numerator: 2, denominator: 1 },
    ]);
    expect(adjusted[0].close).toBe(10);
    expect(adjusted[0].volume).toBe(500);
  });

  it("handles a reverse split", () => {
    const reverse = [bar("2026-03-03", 1), bar("2026-03-04", 10)];
    const adjusted = applySplitAdjustments(reverse, [
      { date: "2026-03-04", numerator: 1, denominator: 10 },
    ]);
    expect(adjusted[0].close).toBeCloseTo(10, 10);
    expect(computeDailyReturns(adjusted)[0].pctChange).toBeCloseTo(0, 10);
  });

  it("compounds multiple splits for the oldest bars", () => {
    const adjusted = applySplitAdjustments([bar("2020-01-02", 100)], [
      { date: "2021-01-04", numerator: 2, denominator: 1 },
      { date: "2023-01-03", numerator: 5, denominator: 1 },
    ]);
    expect(adjusted[0].close).toBeCloseTo(10, 10);
  });

  it("is a no-op when there are no splits — UAMY's real case", () => {
    const adjusted = applySplitAdjustments(unadjusted, []);
    expect(adjusted.map((b) => b.close)).toEqual(unadjusted.map((b) => b.close));
  });

  it("ignores malformed or 1:1 split records", () => {
    const adjusted = applySplitAdjustments([bar("2026-03-03", 20)], [
      { date: "2026-03-04", numerator: 1, denominator: 1 },
      { date: "bad", numerator: 2, denominator: 1 },
      { date: "2026-03-04", numerator: 0, denominator: 1 },
    ]);
    expect(adjusted[0].close).toBe(20);
  });
});

describe("detectSuspectSplits", () => {
  const quiet = Array.from({ length: 20 }, (_, i) =>
    bar(`2026-02-${String(i + 1).padStart(2, "0")}`, 20, 1_000_000)
  );

  it("flags a clean-ratio drop on ordinary volume", () => {
    const suspects = detectSuspectSplits([...quiet, bar("2026-03-04", 10, 1_000_000)]);
    expect(suspects.has("2026-03-04")).toBe(true);
  });

  it("does not flag a same-size drop that traded heavy", () => {
    const suspects = detectSuspectSplits([...quiet, bar("2026-03-04", 10, 25_000_000)]);
    expect(suspects.has("2026-03-04")).toBe(false);
  });

  it("does not flag a large move that is not a clean split ratio", () => {
    // -25.1%, today's actual UAMY move: ratio 1.335, nothing like 2:1.
    const suspects = detectSuspectSplits([...quiet, bar("2026-03-04", 14.98, 1_000_000)]);
    expect(suspects.has("2026-03-04")).toBe(false);
  });

  it("does not flag an exact -33.3% session, which 3:2 would collide with", () => {
    // UAMY really printed 0.5625 -> 0.3750 on 2000-07-05 under fractional pricing.
    const frac = Array.from({ length: 20 }, (_, i) =>
      bar(`2026-02-${String(i + 1).padStart(2, "0")}`, 0.5625, 11_400)
    );
    const suspects = detectSuspectSplits([...frac, bar("2026-03-04", 0.375, 11_400)]);
    expect(suspects.has("2026-03-04")).toBe(false);
  });

  it("flags a reverse-split-shaped jump", () => {
    const suspects = detectSuspectSplits([...quiet, bar("2026-03-04", 200, 1_000_000)]);
    expect(suspects.has("2026-03-04")).toBe(true);
  });

  it("keeps suspected splits visible but unranked", () => {
    const bars = [...quiet, bar("2026-03-04", 10, 1_000_000)];
    const rows = computeDailyReturns(bars, detectSuspectSplits(bars));
    const ranked = rankRows(rows, "declines");
    const suspect = ranked.find((r) => r.date === "2026-03-04");
    expect(suspect).toBeDefined();
    expect(suspect!.rank).toBe(0);
    expect(ranked.filter((r) => r.rank > 0).every((r) => r.date !== "2026-03-04")).toBe(true);
  });

  it("keeps a suspected split out of the worst-day summary", () => {
    const bars = [...quiet, bar("2026-03-04", 10, 1_000_000), bar("2026-03-05", 9.5, 1_000_000)];
    const rows = computeDailyReturns(bars, detectSuspectSplits(bars));
    expect(summarize(rows, "2026-03-05").worstDay!.date).toBe("2026-03-05");
  });
});

describe("withRollingVolume", () => {
  // 40 sessions so the 30-day window has room to complete.
  const series = Array.from({ length: 40 }, (_, i) =>
    bar(`2026-01-${String(i + 1).padStart(2, "0")}`.slice(0, 10), 10 + i, (i + 1) * 1_000)
  );
  const rolling = withRollingVolume(computeDailyReturns(series));

  it("averages the trailing window inclusive of the current session", () => {
    // Rows start at the 2nd bar (volumes 2000..40000). The 5th row covers
    // volumes 2000,3000,4000,5000,6000 => 4000.
    expect(rolling[4].avgVolume5).toBe(4_000);
    expect(rolling[14].avgVolume15).toBe(9_000);
    expect(rolling[29].avgVolume30).toBe(16_500);
  });

  it("reports 0 until each window is complete", () => {
    expect(rolling[3].avgVolume5).toBe(0);
    expect(rolling[4].avgVolume5).toBeGreaterThan(0);
    expect(rolling[13].avgVolume15).toBe(0);
    expect(rolling[14].avgVolume15).toBeGreaterThan(0);
    expect(rolling[28].avgVolume30).toBe(0);
    expect(rolling[29].avgVolume30).toBeGreaterThan(0);
  });

  it("keeps the underlying return row intact", () => {
    expect(rolling[0].date).toBe(computeDailyReturns(series)[0].date);
    expect(rolling[0].pctChange).toBeCloseTo(computeDailyReturns(series)[0].pctChange, 10);
  });

  it("counts zero-volume sessions as zero rather than skipping them", () => {
    const withZeros = computeDailyReturns([
      bar("2026-01-02", 10, 0),
      bar("2026-01-05", 10, 0),
      bar("2026-01-06", 10, 0),
      bar("2026-01-07", 10, 0),
      bar("2026-01-08", 10, 0),
      bar("2026-01-09", 10, 10_000),
    ]);
    const r = withRollingVolume(withZeros);
    // Five rows: volumes 0,0,0,0,10000 => 5-day average 2000 on the last row.
    expect(r[4].avgVolume5).toBe(2_000);
  });

  it("handles an empty series", () => {
    expect(withRollingVolume([])).toEqual([]);
  });
});
