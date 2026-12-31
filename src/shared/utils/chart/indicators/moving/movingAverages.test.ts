import { describe, expect, it } from "vitest";
import {
  barsPerSession,
  dailyMovingAverageAt,
  exponentialMovingAverage,
  extendForMovingAverage,
  simpleMovingAverage,
  type SeriesPoint,
} from "./movingAverages";

const HOUR = 3_600_000;
const DAY = 86_400_000;

/** Daily points stamped at 16:00Z (midday ET) on consecutive weekdays from `startIso`. */
function weekdays(startIso: string, values: number[]): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  let t = Date.parse(`${startIso}T16:00:00Z`);
  for (const y of values) {
    while ([0, 6].includes(new Date(t).getUTCDay())) t += DAY;
    out.push({ x: t, y });
    t += DAY;
  }
  return out;
}

/** `perDay` intraday bars per weekday session, one hour apart from 13:30Z. */
function intraday(startIso: string, days: number, perDay: number, value: (i: number) => number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  let t = Date.parse(`${startIso}T13:30:00Z`);
  let i = 0;
  for (let d = 0; d < days; d++) {
    while ([0, 6].includes(new Date(t).getUTCDay())) t += DAY;
    for (let b = 0; b < perDay; b++) out.push({ x: t + b * HOUR, y: value(i++) });
    t += DAY;
  }
  return out;
}

describe("simpleMovingAverage", () => {
  it("emits from the first visible bar, using the lookback for the window", () => {
    const series = weekdays("2026-01-05", [1, 2, 3, 4, 5, 6]);
    const visibleFrom = series[3].x;
    const sma = simpleMovingAverage(series, 3, visibleFrom);
    expect(sma.map((p) => p.x)).toEqual([series[3].x, series[4].x, series[5].x]);
    expect(sma.map((p) => p.y)).toEqual([3, 4, 5]);
  });

  it("averages over what exists where history starts inside the window", () => {
    const series = weekdays("2026-01-05", [2, 4, 6]);
    expect(simpleMovingAverage(series, 20, series[0].x).map((p) => p.y)).toEqual([2, 3, 4]);
  });
});

describe("exponentialMovingAverage", () => {
  it("seeds with the simple average of the first window, then smooths", () => {
    const series = weekdays("2026-01-05", [1, 2, 3, 4]);
    const ema = exponentialMovingAverage(series, 3, series[0].x);
    const k = 2 / 4;
    expect(ema[2].y).toBeCloseTo(2);
    expect(ema[3].y).toBeCloseTo(4 * k + 2 * (1 - k));
    expect(ema).toHaveLength(4);
  });
});

describe("barsPerSession", () => {
  it("reads intraday, daily and weekly spacing", () => {
    expect(barsPerSession(intraday("2026-03-02", 5, 7, () => 1))).toBe(7);
    expect(barsPerSession(weekdays("2026-03-02", [1, 2, 3, 4, 5, 6]))).toBe(1);
    const weekly = [0, 1, 2, 3].map((w) => ({ x: Date.parse("2026-03-02T14:30:00Z") + w * 7 * DAY, y: 1 }));
    expect(barsPerSession(weekly)).toBeLessThan(1);
  });
});

describe("extendForMovingAverage", () => {
  it("prefers same-interval lookback and drops anything at or after the first visible bar", () => {
    const all = intraday("2026-03-02", 10, 7, (i) => i);
    const visible = all.slice(35);
    const lookback = all.slice(0, 40);
    const extended = extendForMovingAverage(visible, lookback, [], 35);
    expect(extended).toEqual(all);
  });

  it("pads a short lookback with daily closes repeated per session", () => {
    const visible = intraday("2026-03-09", 2, 7, () => 10);
    const daily = weekdays("2026-03-02", [1, 2, 3, 4, 5]);
    const extended = extendForMovingAverage(visible, [], daily, 14);
    expect(extended).toHaveLength(14 + visible.length);
    expect(extended.slice(0, 14).map((p) => p.y)).toEqual([4, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5]);
  });

  it("never pads a weekly chart from daily closes", () => {
    const weekly = [0, 1, 2, 3].map((w) => ({ x: Date.parse("2026-03-02T14:30:00Z") + w * 7 * DAY, y: 1 }));
    const daily = weekdays("2026-01-05", [1, 2, 3]);
    expect(extendForMovingAverage(weekly, [], daily, 10)).toEqual(weekly);
  });

  it("gives an SMA that starts on the first visible bar", () => {
    const all = weekdays("2025-01-06", Array.from({ length: 300 }, (_, i) => i + 1));
    const visible = all.slice(250);
    const extended = extendForMovingAverage(visible, all.slice(0, 250), []);
    const sma = simpleMovingAverage(extended, 200, visible[0].x);
    expect(sma[0].x).toBe(visible[0].x);
    expect(sma).toHaveLength(visible.length);
    // Mean of 52..251
    expect(sma[0].y).toBeCloseTo((52 + 251) / 2);
  });
});

describe("dailyMovingAverageAt", () => {
  it("is the textbook DMA on daily bars", () => {
    const daily = weekdays("2026-01-05", [1, 2, 3, 4, 5, 6]);
    const dma = dailyMovingAverageAt(daily.slice(3), daily, 3);
    expect(dma.map((p) => p.y)).toEqual([3, 4, 5]);
  });

  it("reads the live DMA at every intraday bar, from the first one", () => {
    const daily = weekdays("2026-03-02", [10, 20, 30, 40, 50]);
    // Monday 2026-03-09 intraday bars
    const bars = intraday("2026-03-09", 1, 3, (i) => [60, 70, 80][i]);
    const dma = dailyMovingAverageAt(bars, daily, 3);
    expect(dma).toHaveLength(3);
    expect(dma[0].x).toBe(bars[0].x);
    expect(dma.map((p) => p.y)).toEqual([(40 + 50 + 60) / 3, (40 + 50 + 70) / 3, (40 + 50 + 80) / 3]);
  });

  it("averages over the closes that exist before the window is full", () => {
    const daily = weekdays("2026-03-02", [10]);
    const bars = weekdays("2026-03-03", [20]);
    expect(dailyMovingAverageAt(bars, daily, 50)[0].y).toBe(15);
  });
});
