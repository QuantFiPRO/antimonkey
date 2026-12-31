import { describe, expect, it } from "vitest";
import type { ChartBar } from "../../series/chartSeriesTiers";
import { sniperActivity } from "./sniperActivity";

function bars(count = 130): ChartBar[] {
  return Array.from({ length: count }, (_, i) => ({ time: i * 3_600_000, open: 100, high: 100.5, low: 99.5, close: 100, volume: 1000 }));
}
describe("SNIP observed activity", () => {
  it("marks one trend-aligned breakout per bar, carrying its volume, with a finite structure level", () => {
    const source = bars();
    source[80] = { ...source[80], high: 105, close: 104.8, volume: 3500 };
    for (let i = 81; i < source.length; i++) source[i] = { ...source[i], open: 104, low: 103, high: 105, close: 104 };
    const result = sniperActivity(source);
    expect(result.activity.filter(e => e.time === source[80].time)).toMatchObject([{ kind: "breakout", side: "bull", strength: 3.5 }]);
    expect(result.levels[0]).toEqual({ start: source[80].time, end: source[104].time, price: 100.5, side: "bull" });
    expect(result.activity.some(e => e.time < source[80].time)).toBe(false);
  });
  it("expires a broken breakout level and does not change older events when bars arrive", () => {
    const source = bars(); source[80] = { ...source[80], high: 105, close: 104.8, volume: 3500 };
    const prefix = sniperActivity(source.slice(0, 81));
    const full = sniperActivity(source);
    expect(full.activity.filter(e => e.time <= source[80].time)).toEqual(prefix.activity);
    expect(full.levels[0].end).toBe(source[81].time);
    expect(full.levels[0].end).toBeLessThan(source.at(-1)!.time);
  });
  it("marks a standalone volume pulse only at a 20-bar volume high of at least 3×", () => {
    const source = bars(); source[80] = { ...source[80], close: 100.2, high: 100.3, low: 99.9, volume: 3500 }; source[85] = { ...source[85], volume: 2500 };
    const volume = sniperActivity(source).activity.filter(e => e.kind === "volume");
    expect(volume.map(e => [e.time, e.strength])).toEqual([[source[80].time, 3.5]]);
  });
  it("identifies high-volume wick rejection, not an inferred smart-money trade", () => {
    const source = bars(); source[80] = { ...source[80], high: 108, close: 99.8, volume: 2500 };
    expect(sniperActivity(source).activity.find(e => e.kind === "rejection"))
      .toMatchObject({ time: source[80].time, side: "bear", price: 108 });
    expect(sniperActivity(source.map(b => ({ ...b, volume: 0 }))).activity).toEqual([]);
  });
  it("marks confirmed compression and preserves event history through a release", () => {
    const source = bars(170).map((bar, i) => {
      const close = i < 80 ? 100 + Math.sin(i / 2) * 2 : i < 155 ? 100 : 104;
      return { ...bar, open: close, close, high: close + .5, low: close - .5, volume: i === 155 ? 2500 : 1000 };
    });
    const result = sniperActivity(source);
    expect(result.compressions.length).toBeGreaterThan(0);
    expect(result.compressions.every(run => run.start <= run.end && run.upper >= run.lower)).toBe(true);
    const prefix = sniperActivity(source.slice(0, 120));
    expect(result.activity.filter(e => e.time < source[120].time)).toEqual(prefix.activity);
  });
});
