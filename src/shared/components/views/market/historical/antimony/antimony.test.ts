import { describe, expect, it } from "vitest";
import { LB_PER_T, POINTS, POINTS_BY_SERIES, SERIES, dateToTime, formatDate, formatPrice } from "./antimonyData";
import { linearTicks, logTicks, nearestIndex, presetRange, timeTicks, valueDomain } from "./antimonyScale";
import { makePlot, stepPath } from "./antimonyPaths";

describe("antimony price bundle", () => {
  it("reaches back to 1900 and forward past 2026, oldest first", () => {
    expect(POINTS[0].date).toBe("1900");
    expect(POINTS.at(-1)!.date >= "2026").toBe(true);
    for (let index = 1; index < POINTS.length; index++) expect(POINTS[index].time >= POINTS[index - 1].time).toBe(true);
  });

  it("keeps one observation per series and date, every value positive with a source", () => {
    const keys = new Set(POINTS.map((point) => `${point.series}|${point.date}`));
    expect(keys.size).toBe(POINTS.length);
    for (const point of POINTS) {
      expect(point.usdPerT).toBeGreaterThan(0);
      expect(point.sourceUrl).toMatch(/^https:\/\//);
      // A source opens in the browser: never a bulk archive that would download instead.
      expect(point.sourceUrl).not.toMatch(/\.zip$/i);
    }
  });

  it("fills 1998–2017 with quarterly dealer averages, none of them interpolated", () => {
    const quarters = POINTS_BY_SERIES.quarterly.map((point) => point.date);
    expect(quarters[0]).toBe("1998-Q1");
    expect(quarters.at(-1)).toBe("2017-Q4");
    expect(quarters).not.toContain("2000-Q2");
  });

  it("charts the monthly import series without its thin months", () => {
    expect(POINTS_BY_SERIES.census.length).toBeGreaterThan(190);
    expect(POINTS_BY_SERIES.census.some((point) => point.thin)).toBe(false);
  });

  it("describes every series it draws", () => {
    for (const series of SERIES) {
      expect(series.publisher && series.basis && series.product).toBeTruthy();
      expect(POINTS_BY_SERIES[series.id].length).toBeGreaterThan(0);
    }
  });

  it("places dates at the middle of their own period", () => {
    expect(dateToTime("2011")).toBe(Date.UTC(2011, 6, 1));
    expect(dateToTime("2025-06")).toBe(Date.UTC(2025, 5, 15));
    expect(dateToTime("2008-Q3")).toBe(Date.UTC(2008, 7, 15));
    expect(formatDate("2008-Q3")).toBe("Q3 2008");
    expect(dateToTime("2026-05-26")).toBe(Date.UTC(2026, 4, 26));
    expect(formatDate("2026-05-26")).toBe("May 26, 2026");
    expect(formatDate("2025-06")).toBe("Jun 2025");
  });

  it("converts per ton to per pound with one factor", () => {
    expect(formatPrice(60_627.12, "lb")).toBe("$27.5");
    expect(formatPrice(5_886.34, "lb")).toBe("$2.67");
    expect(formatPrice(LB_PER_T * 10, "t")).toBe("$22,046");
    expect(formatPrice(52_372, "t", true)).toBe("$52.4k");
    expect(formatPrice(LB_PER_T * 10, "lb", true)).toBe("$10");
  });
});

describe("antimony chart maths", () => {
  it("draws decades on a wide log axis and 1-2-5 steps on a narrow one", () => {
    expect(logTicks(150, 70_000)).toEqual([1_000, 10_000]);
    expect(logTicks(5_000, 60_000)).toEqual([5_000, 10_000, 20_000, 50_000]);
    expect(linearTicks(0, 60_000, 4)).toEqual([0, 20_000, 40_000, 60_000]);
  });

  it("ends every preset at the newest observation", () => {
    const first = Date.UTC(1900, 6, 1), last = Date.UTC(2026, 8, 15);
    const five = presetRange("5y", first, last);
    expect(five.to).toBeGreaterThan(last);
    expect(Math.round((five.to - five.from) / (365.2425 * 86_400_000))).toBe(5);
    expect(presetRange("all", first, last).from).toBeLessThan(first);
  });

  it("spaces year labels by the width available", () => {
    const range = { from: Date.UTC(1900, 0, 1), to: Date.UTC(2027, 0, 1) };
    const wide = timeTicks(range, 1600), narrow = timeTicks(range, 340);
    expect(wide.length).toBeGreaterThan(narrow.length);
    expect(narrow.length).toBeLessThanOrEqual(6);
  });

  it("finds the nearest observation and pads the value domain", () => {
    const items = [{ time: 0 }, { time: 10 }, { time: 20 }];
    expect(nearestIndex(items, 14)).toBe(1);
    expect(nearestIndex(items, 16)).toBe(2);
    const [low, high] = valueDomain([200, 60_000], true);
    expect(low).toBeLessThan(200);
    expect(high).toBeGreaterThan(60_000);
  });

  it("joins consecutive annual treads with risers and breaks across gaps", () => {
    const plot = makePlot({ from: Date.UTC(2000, 0, 1), to: Date.UTC(2004, 0, 1) }, [1, 100], false, 400, 100);
    const year = (date: string, usdPerT: number) => ({ ...POINTS[0], date, usdPerT });
    expect(stepPath([year("2000", 10), year("2001", 20)], plot).match(/M/g)).toHaveLength(1);
    expect(stepPath([year("2000", 10), year("2002", 20)], plot).match(/M/g)).toHaveLength(2);
  });
});
