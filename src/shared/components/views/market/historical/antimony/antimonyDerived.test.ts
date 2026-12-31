import { describe, expect, it } from "vitest";
import { POINTS } from "./antimonyData";
import { change, formatPercent, offHigh, previousPeriod, yearEarlier, yearOverYear } from "./antimonyDerived";

const PAGE_SOURCES = import.meta.glob<string>(["./*.{ts,tsx}", "!./*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true });
const find = (series: string, date: string) => {
  const point = POINTS.find((candidate) => candidate.series === series && candidate.date === date);
  if (!point) throw new Error(`missing ${series} ${date}`);
  return point;
};
const value = (series: string, date: string) => find(series, date).usdPerT;

describe("periods", () => {
  it("steps back at the date's own precision", () => {
    expect(previousPeriod("2011")).toBe("2010");
    expect(previousPeriod("2008-Q1")).toBe("2007-Q4");
    expect(previousPeriod("2026-01")).toBe("2025-12");
    expect(previousPeriod("2026-05-26")).toBe("2026-04");
    expect(yearEarlier("2008-Q3")).toBe("2007-Q3");
    expect(yearEarlier("2026-05-26")).toBe("2025-05");
  });
});

describe("change and year over year", () => {
  it("uses the same series when it has the earlier value", () => {
    expect(yearOverYear(find("census", "2026-09"))).toEqual({ change: value("census", "2026-09") / value("census", "2025-09") - 1, series: "census", date: "2025-09" });
    expect(change(find("census", "2026-09"))?.series).toBe("census");
  });

  it("falls back to another series over the earlier period, and names it", () => {
    // The import series starts in January 2010: a year earlier is the dealer's first quarter of 2009.
    expect(yearOverYear(find("census", "2010-02"))).toEqual({ change: value("census", "2010-02") / value("quarterly", "2009-Q1") - 1, series: "quarterly", date: "2009-Q1" });
    // A dated Rotterdam price compares with the import price of the same month a year earlier.
    expect(yearOverYear(find("market", "2026-05-26"))?.series).toBe("census");
    // The first 1929 quote changes from the 1928 unit value.
    expect(change(find("dealer", "1929-01"))).toEqual({ change: value("dealer", "1929-01") / value("ds140", "1928") - 1, series: "ds140", date: "1928" });
  });

  it("leaves only the very first observation without an earlier value", () => {
    const missing = POINTS.filter((point) => change(point) === null || yearOverYear(point) === null).map((point) => `${point.series}|${point.date}`);
    expect(missing).toEqual(["ds140|1900"]);
  });
});

describe("real price and distance from the high", () => {
  it("has a real price for every row", () => {
    for (const point of POINTS) expect(point.realUsdPerT).toBeGreaterThan(0);
    // 1900's $209/t is several thousand of today's dollars.
    expect(find("ds140", "1900").realUsdPerT).toBeGreaterThan(5_000);
  });

  it("is zero at a new high and negative below it", () => {
    expect(offHigh(find("market", "2025-06"))).toBeCloseTo(0, 10);
    expect(offHigh(find("market", "2026-05-26"))).toBeCloseTo(value("market", "2026-05-26") / value("market", "2025-06") - 1, 10);
    for (const point of POINTS.filter((candidate) => !candidate.thin)) expect(offHigh(point)).toBeLessThanOrEqual(1e-12);
  });

  it("formats percentages with a true minus sign", () => {
    expect(formatPercent(0.1234)).toBe("+12.3%");
    expect(formatPercent(-0.04)).toBe("−4.0%");
  });
});

describe("runtime data", () => {
  it("reads only the bundled JSON: no fetch, database or HTTP client in the page", () => {
    const offenders = Object.entries(PAGE_SOURCES)
      .filter(([, text]) => /\bfetch\(|XMLHttpRequest|pocketbase|influx|plugin-http|invoke\(/i.test(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
    expect(PAGE_SOURCES["./antimonyData.ts"]).toContain('from "../../../../../data/antimony/antimonyPrices.json"');
  });
});
