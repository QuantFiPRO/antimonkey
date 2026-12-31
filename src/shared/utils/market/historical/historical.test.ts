import { describe,it,expect } from "vitest";
import { computeDailyReturns,formatCompactUsd,formatCompactVolume,formatMultiple,mergeDailyBars,toSessionDate } from "./historical";
import { bar } from "./series/historicalFixtures";

describe("compact number formats", () => {
  it("keeps volume to three significant figures", () => {
    expect(formatCompactVolume(950)).toBe("950");
    expect(formatCompactVolume(1_234)).toBe("1.23K");
    expect(formatCompactVolume(12_345)).toBe("12.3K");
    expect(formatCompactVolume(123_456)).toBe("123K");
    expect(formatCompactVolume(1_234_567)).toBe("1.23M");
    expect(formatCompactVolume(12_345_678)).toBe("12.3M");
    expect(formatCompactVolume(2_000_000_000)).toBe("2.00B");
  });

  it("carries a value that rounds up into the next unit", () => {
    expect(formatCompactVolume(999.6)).toBe("1.00K");
    expect(formatCompactVolume(999_950)).toBe("1.00M");
  });

  it("writes dollars the same way, signed only when asked", () => {
    expect(formatCompactUsd(365_961)).toBe("$366K");
    expect(formatCompactUsd(1_234_567)).toBe("$1.23M");
    expect(formatCompactUsd(945.2)).toBe("$945");
    expect(formatCompactUsd(-70_236, true)).toBe("-$70.2K");
    expect(formatCompactUsd(60_064, true)).toBe("+$60.1K");
    expect(formatCompactUsd(0, true)).toBe("$0");
  });

  it("keeps a volume multiple narrow at any size", () => {
    expect(formatMultiple(2.346)).toBe("2.35×");
    expect(formatMultiple(12.34)).toBe("12.3×");
    expect(formatMultiple(123.4)).toBe("123×");
  });
});

describe("toSessionDate", () => {
  it("maps an InfluxDB midnight-ET stamp to its session date", () => {
    // Stored as UTC of midnight ET: 04:00Z in EDT, 05:00Z in EST.
    expect(toSessionDate("2026-08-11T04:00:00Z")).toBe("2026-08-11");
    expect(toSessionDate("2026-01-05T05:00:00Z")).toBe("2026-01-05");
  });

  it("maps a Yahoo market-open stamp to the same session date", () => {
    // Yahoo stamps daily bars at 09:30 ET => 13:30Z during EDT.
    expect(toSessionDate("2026-08-12T13:30:00Z")).toBe("2026-08-12");
  });

  it("does not let a late-evening UTC stamp roll into the next session", () => {
    // 23:00 ET on Aug 11 is 03:00Z on Aug 12 — still the Aug 11 session.
    expect(toSessionDate("2026-08-12T03:00:00Z")).toBe("2026-08-11");
  });

  it("passes through plain dates and rejects junk", () => {
    expect(toSessionDate("2026-08-12")).toBe("2026-08-12");
    expect(toSessionDate("not-a-date")).toBe("");
    expect(toSessionDate("")).toBe("");
  });
});

describe("mergeDailyBars — date ordering", () => {
  it("sorts out-of-order input ascending", () => {
    const merged = mergeDailyBars([
      bar("2026-08-12", 4.93),
      bar("2026-08-10", 6.67),
      bar("2026-08-11", 6.58),
    ]);
    expect(merged.map((b) => b.date)).toEqual(["2026-08-10", "2026-08-11", "2026-08-12"]);
  });

  it("deduplicates repeated session dates", () => {
    const merged = mergeDailyBars([bar("2026-08-11", 6.58), bar("2026-08-11", 6.58)]);
    expect(merged).toHaveLength(1);
  });

  it("prefers the live bar over the stored one for the same session", () => {
    const merged = mergeDailyBars([bar("2026-08-12", 5.4)], [bar("2026-08-12", 4.93)]);
    expect(merged).toHaveLength(1);
    expect(merged[0].close).toBe(4.93);
  });

  it("appends a live session the stored series does not have yet", () => {
    const merged = mergeDailyBars([bar("2026-08-11", 6.58)], [bar("2026-08-12", 4.93)]);
    expect(merged.map((b) => b.date)).toEqual(["2026-08-11", "2026-08-12"]);
  });

  it("drops unusable bars instead of ranking them", () => {
    const merged = mergeDailyBars([
      bar("2026-08-11", 6.58),
      { ...bar("2026-08-12", 0), close: 0 },
      { ...bar("bad-date", 5) },
      { ...bar("2026-08-13", Number.NaN) },
    ]);
    expect(merged.map((b) => b.date)).toEqual(["2026-08-11"]);
  });
});

describe("computeDailyReturns", () => {
  it("computes close-to-close percent change", () => {
    const rows = computeDailyReturns([bar("2026-08-11", 6.58), bar("2026-08-12", 4.9285)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].pctChange).toBeCloseTo(-25.099, 3);
    expect(rows[0].prevClose).toBe(6.58);
    expect(rows[0].close).toBe(4.9285);
  });

  it("signs gains positive and declines negative", () => {
    const rows = computeDailyReturns([bar("2026-01-02", 10), bar("2026-01-05", 12), bar("2026-01-06", 6)]);
    expect(rows[0].pctChange).toBeCloseTo(20, 10);
    expect(rows[1].pctChange).toBeCloseTo(-50, 10);
  });

  it("omits the first bar, which has no previous close", () => {
    const rows = computeDailyReturns([bar("2026-01-02", 10), bar("2026-01-05", 11)]);
    expect(rows.map((r) => r.date)).toEqual(["2026-01-05"]);
  });

  it("returns nothing for a single bar or an empty series", () => {
    expect(computeDailyReturns([bar("2026-01-02", 10)])).toEqual([]);
    expect(computeDailyReturns([])).toEqual([]);
  });

  it("computes dollar volume from close x volume, and zeroes missing volume", () => {
    const rows = computeDailyReturns([bar("2026-01-02", 10, 0), bar("2026-01-05", 5, 1_000)]);
    expect(rows[0].dollarVolume).toBe(5_000);
    const noVol = computeDailyReturns([bar("2026-01-02", 10), { ...bar("2026-01-05", 5), volume: 0 }]);
    expect(noVol[0].volume).toBe(0);
    expect(noVol[0].dollarVolume).toBe(0);
  });

  it("computes returns in date order even when input is shuffled", () => {
    const shuffled = computeDailyReturns([
      bar("2026-01-06", 6),
      bar("2026-01-02", 10),
      bar("2026-01-05", 12),
    ]);
    expect(shuffled.map((r) => r.date)).toEqual(["2026-01-05", "2026-01-06"]);
    expect(shuffled[0].pctChange).toBeCloseTo(20, 10);
    expect(shuffled[1].pctChange).toBeCloseTo(-50, 10);
  });
});
