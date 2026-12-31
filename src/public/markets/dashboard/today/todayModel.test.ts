import { describe, expect, it } from "vitest";
import { fiftyTwoWeekRange, formatShares, gaugePosition, recentVolumes } from "./todayModel";

const DAY = 86_400_000;
const bar = (time: number, low: number, high: number) => ({ time, open: low, high, low, close: high, volume: 1 });

describe("phone Today panel model", () => {
  it("clamps positions on a rail and centres a flat one", () => {
    expect(gaugePosition(3.25, 3.18, 3.32)).toBeCloseTo(50);
    expect(gaugePosition(5, 1, 1)).toBe(50);
    expect(gaugePosition(-1, 0, 10)).toBe(0);
    expect(gaugePosition(11, 0, 10)).toBe(100);
  });

  it("takes the last completed sessions and puts the quote's volume last", () => {
    const session = Date.UTC(2026, 10, 11, 18);
    const bars = Array.from({ length: 35 }, (_, i) => ({ ...bar(session - (34 - i) * DAY, 1, 2), volume: (i + 1) * 100 }));
    const result = recentVolumes(bars, session, 2_500, 30);
    expect(result.past).toHaveLength(30);
    expect(result.past.at(-1)).toBe(3_400);
    expect(result.today).toBe(2_500);
    expect(result.average).toBe((500 + 3_400) / 2);
    expect(recentVolumes(bars.slice(-10), session, 0).average).toBeNull();
  });

  it("only calls a range 52-week when the history reaches back a year", () => {
    const now = Date.UTC(2026, 10, 11);
    const year = Array.from({ length: 366 }, (_, i) => bar(now - (365 - i) * DAY, 3 + i / 100, 4 + i / 100));
    expect(fiftyTwoWeekRange(year, now, { low: 2.5, high: 5 })).toEqual({ low: 2.5, high: 7.65 });
    expect(fiftyTwoWeekRange(year.slice(-120), now)).toBeNull();
    expect(fiftyTwoWeekRange([], now)).toBeNull();
  });

  it("formats share counts compactly", () => {
    expect(formatShares(2_291_293)).toBe("2.29M");
    expect(formatShares(6_040_000_000)).toBe("6.04B");
    expect(formatShares(48_500)).toBe("48.5K");
  });
});
