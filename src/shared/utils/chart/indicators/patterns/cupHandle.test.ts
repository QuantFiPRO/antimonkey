import { describe, expect, it } from "vitest";
import type { ChartBar } from "../../series/chartSeriesTiers";
import { detectCupHandle } from "./cupHandle";
import { cupHandleOverlays } from "./cupHandleOverlays";
import { appendPriceStudies } from "../chartOverlays";
import { emptyChartSnapshot } from "../../series/chartSeriesTiers";
import type { ChartOverlay } from "@/shared/components/charts/render/model/types";

function fixture({ vShape = false, handleDepth = 1, rightRim = 10, noise = 0 } = {}): ChartBar[] {
  return Array.from({ length: 141 }, (_, i) => {
    let price: number;
    if (i < 20) price = 7 + i / 20 * 3;
    else if (i <= 120) {
      const t = Math.abs(i - 70) / 50;
      price = 6 + ((i < 70 ? 10 : rightRim) - 6) * (vShape ? t : t * t);
    } else {
      const t = (i - 130) / 10;
      price = rightRim - handleDepth + handleDepth * t * t - .05;
    }
    price += noise * Math.sin(i * 2.1);
    return { time: Date.UTC(2026, 0, 1) + i * 3_600_000, open: price,
      high: price + .04, low: price - .04, close: price, volume: 1000 };
  });
}

describe("Cup & Handle Montana Magnum Edition", () => {
  it("fits a broad rounded cup and real shallow handle near the latest bar", () => {
    const pattern = detectCupHandle(fixture())!;
    expect(pattern).not.toBeNull();
    expect([pattern.left, pattern.bottom, pattern.right, pattern.handleLow, pattern.end]).toEqual([20, 70, 120, 130, 140]);
    expect(pattern.breakout).toBeNull();
    expect(pattern.rim).toBeCloseTo(10.04);
  });

  it.each([9.8, 10.2])("accepts nearby rims in either direction (%s)", rightRim => {
    expect(detectCupHandle(fixture({ rightRim }))).not.toBeNull();
  });

  it("tolerates moderate candle noise", () => {
    expect(detectCupHandle(fixture({ noise: .07 }))).not.toBeNull();
  });

  it("rejects a V, mismatched rims, and a handle below the upper half of the cup", () => {
    expect(detectCupHandle(fixture({ vShape: true }))).toBeNull();
    expect(detectCupHandle(fixture({ rightRim: 12 }))).toBeNull();
    expect(detectCupHandle(fixture({ handleDepth: 2.8 }))).toBeNull();
  });

  it("requires an actual pullback and recovery rather than inventing a handle", () => {
    expect(detectCupHandle(fixture().slice(0, 121))).toBeNull();
    expect(detectCupHandle(fixture({ handleDepth: 0 }))).toBeNull();
    const falling = fixture().map((bar, i) => i > 130 ? { ...bar, low: 8.8 - (i - 130) * .02,
      open: 8.9 - (i - 130) * .02, close: 8.9 - (i - 130) * .02 } : bar);
    expect(detectCupHandle(falling)).toBeNull();
  });

  function withTail(closes: number[]): ChartBar[] {
    const bars = fixture(), last = bars[bars.length - 1];
    return [...bars, ...closes.map((close, i) => ({ time: last.time + (i + 1) * 3_600_000,
      open: close, close, high: close + .04, low: close - .04, volume: 1000 }))];
  }

  it("marks a fresh observed breakout and removes old or failed setups", () => {
    expect(detectCupHandle(withTail([10.4, 10.5]))?.breakout).toBe(141);
    expect(detectCupHandle(withTail(Array(40).fill(10.5)))).toBeNull();
    expect(detectCupHandle(withTail([10.4, 7]))).toBeNull();
    expect(detectCupHandle(withTail(Array(40).fill(9.7)))).toBeNull();
  });

  it("adapts to time resolution and price units without a hardcoded March date", () => {
    for (const interval of [60_000, 3_600_000, 14_400_000, 86_400_000]) {
      const bars = fixture().map((bar, i) => ({ ...bar, time: Date.UTC(2025, 0, 1) + i * interval,
        open: bar.open * 100, high: bar.high * 100, low: bar.low * 100, close: bar.close * 100 }));
      expect(detectCupHandle(bars)?.right).toBe(120);
    }
  });

  it("bounds a long intraday search and retains the terminal observation", () => {
    const dense = fixture().flatMap((bar, i) => Array.from({ length: 40 }, (_, j) => ({ ...bar,
      time: Date.UTC(2026, 0, 1) + (i * 40 + j) * 60_000 })));
    const start = performance.now(), result = detectCupHandle(dense)!;
    expect(result).not.toBeNull();
    expect(result.bars.length).toBeLessThanOrEqual(600);
    expect(result.bars[result.bars.length - 1].time).toBe(dense[dense.length - 1].time);
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it("refuses invalid, unordered, short and flat data without mutating input", () => {
    const bars = fixture(), copy = structuredClone(bars);
    detectCupHandle(bars);
    expect(bars).toEqual(copy);
    expect(detectCupHandle(bars.slice(0, 30))).toBeNull();
    expect(detectCupHandle([...bars].reverse())).toBeNull();
    expect(detectCupHandle(bars.map(b => ({ ...b, close: NaN })))).toBeNull();
    expect(detectCupHandle(bars.map(b => ({ ...b, open: 10, close: 10, high: 10, low: 10 })))).toBeNull();
  });

  it("creates price-scale ribbons, a fitted handle and a breakout reference without future points", () => {
    const bars = fixture(), overlays = cupHandleOverlays(bars, String);
    expect(overlays).toHaveLength(4);
    expect(overlays.every(ov => ov.sameScale && ov.data.every(p => p.x <= bars[140].time))).toBe(true);
    expect(overlays[0].data[50].y).toBeCloseTo(bars[70].low);
    expect(overlays[1].data[10].y).toBeCloseTo(bars[130].low);
    expect(overlays[0].band?.upper).toHaveLength(overlays[0].data.length);
    expect(overlays[3].label).toBe("C&H Breakout level");
    expect(cupHandleOverlays(withTail([10.4]), String)[3].label).toBe("C&H Breakout observed");
    expect(cupHandleOverlays([], String)).toEqual([]);
  });

  it("integrates the toggle into the shared desktop/public price-study pipeline", () => {
    const bars = fixture(), result: ChartOverlay[] = [];
    const options = { bars, tier: bars, selected: new Set<string>(), visible: [], daily: [], base: [],
      snapshot: emptyChartSnapshot("UAMY", bars[bars.length - 1].time), chartRange: "6M" as const, resolution: "1h" as const, fiveMinuteCandles: false,
      maAvailable: false, intradayRefsAvailable: false, active: { bb: false, rsi: false },
      colors: { bb: "", bbBasis: "", rsi: "", vwap: "" }, formatValue: String };
    appendPriceStudies(result, options);
    expect(result).toEqual([]);
    options.selected.add("cup-handle");
    appendPriceStudies(result, options);
    expect(result).toHaveLength(4);
  });
});
