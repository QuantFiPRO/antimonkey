import { describe, expect, it } from "vitest";
import { formatPriceTick, linearPriceAxis, logPriceAxis, roundTicks } from "./chartAxis";

const isRound = (value: number, step: number) => Math.abs(value / step - Math.round(value / step)) < 1e-9;

describe("price axis", () => {
  it("hugs a 1D session instead of snapping out to the next tenth", () => {
    const axis = linearPriceAxis(3.97, 4.24);
    expect(axis.min).toBeGreaterThan(3.93);
    expect(axis.max).toBeLessThan(4.27);
    expect(axis.ticks.length).toBeGreaterThanOrEqual(4);
    expect(axis.ticks.length).toBeLessThanOrEqual(7);
    for (const tick of axis.ticks) {
      expect(tick).toBeGreaterThanOrEqual(axis.min);
      expect(tick).toBeLessThanOrEqual(axis.max);
      expect(isRound(tick, axis.step)).toBe(true);
    }
  });

  it("only steps by 1, 2 or 5 of a power of ten, so labels never land on $4.025", () => {
    for (const [low, high] of [[3.97, 4.09], [0.71, 17.5], [2.4, 2.47], [120, 980], [1.02, 1.6]]) {
      const { step, ticks } = linearPriceAxis(low, high);
      const mantissa = Number((step / 10 ** Math.floor(Math.log10(step))).toFixed(6));
      expect([1, 2, 5]).toContain(mantissa);
      expect(new Set(ticks.map((tick) => formatPriceTick(tick, step))).size).toBe(ticks.length);
    }
  });

  it("never pads a price axis below zero", () => {
    expect(linearPriceAxis(0.71, 17.5).min).toBe(0);
  });

  it("keeps a flat series readable", () => {
    const axis = linearPriceAxis(4, 4);
    expect(axis.max).toBeGreaterThan(axis.min);
    expect(axis.ticks.length).toBeGreaterThanOrEqual(2);
  });

  it("puts log ticks on 1-2-5 values and falls back to linear for a narrow span", () => {
    expect(logPriceAxis(0.6, 19).ticks).toEqual([1, 2, 5, 10]);
    const narrow = logPriceAxis(3.4, 5.3);
    expect(narrow.ticks.length).toBeGreaterThanOrEqual(3);
    for (const tick of narrow.ticks) expect(isRound(tick, narrow.step)).toBe(true);
  });

  it("drops cents when every label is a whole dollar", () => {
    expect(formatPriceTick(15, 5)).toBe("$15");
    expect(formatPriceTick(4.05, 0.05)).toBe("$4.05");
    expect(formatPriceTick(4, 0.05)).toBe("$4.00");
    expect(formatPriceTick(0.305, 0.005)).toBe("$0.305");
  });

  it("respects a minimum step", () => {
    const { step } = roundTicks(0, 3, 6, 7, 1);
    expect(step).toBeGreaterThanOrEqual(1);
  });
});
