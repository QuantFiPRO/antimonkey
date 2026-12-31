import { describe, expect, it, vi } from "vitest";
import { canRenderPriceSeries, drawPriceBars, pricePointsForStyle, pricePointsFromBars, priceScaleValues } from "./chartPriceStyle";
import { buildMarketCoordinates } from "../../display/render/transition/chartTransition";

const bars = [
  { time: 10, open: 10, high: 15, low: 8, close: 12, volume: 100 },
  { time: 20, open: 12, high: 14, low: 7, close: 9, volume: 200 },
];
const points = pricePointsFromBars(bars);
const plot = { x: 0, y: 0, width: 100, height: 100 };

function context() {
  return {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(),
    setLineDash: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), fillRect: vi.fn(),
    strokeStyle: "", fillStyle: "", lineWidth: 0,
  };
}

describe("price chart styles", () => {
  it("renders the real first five-minute candle without requiring a second bar or inventing an observation", () => {
    const first = pricePointsForStyle(bars, "candles", "1D");
    expect(first).toHaveLength(1);
    expect(canRenderPriceSeries(first, "candles")).toBe(true);
    expect(canRenderPriceSeries(first, "gradient")).toBe(false);
    expect(canRenderPriceSeries([{ x: 0, y: 12 }], "candles")).toBe(false);
    expect(canRenderPriceSeries([], "candles")).toBe(false);
  });
  it("combines actual one-minute observations into visible five-minute 1D candles", () => {
    const open = Date.parse("2026-10-02T13:30:00Z");
    const observations = [
      { ...bars[0], time: open },
      { ...bars[1], time: open + 60_000 },
      { ...bars[0], time: open + 300_000 },
    ];
    const result = pricePointsForStyle(observations, "candles", "1D");
    expect(result).toEqual([
      { x: open, y: 9, open: 10, high: 15, low: 7, close: 9 },
      { x: open + 300_000, y: 12, open: 10, high: 15, low: 8, close: 12 },
    ]);
    expect(buildMarketCoordinates(result)[0]).toMatchObject(result[0]);
    expect(observations[0]).toEqual({ ...bars[0], time: open });
  });

  it("retains line detail and does not invent candles in missing five-minute intervals", () => {
    const observations = [{ ...bars[0], time: 0 }, { ...bars[1], time: 900_000 }];
    expect(pricePointsForStyle(observations, "gradient", "1D")).toEqual(pricePointsFromBars(observations));
    expect(pricePointsForStyle(observations, "candles", "1M")).toEqual(pricePointsFromBars(observations));
    expect(pricePointsForStyle(observations, "candles", "1D").map(point => point.x)).toEqual([0, 900_000]);
  });
  it("retains actual OHLC and includes wick extrema only on candles", () => {
    expect(points[0]).toEqual({ x: 10, y: 12, open: 10, high: 15, low: 8, close: 12 });
    expect(priceScaleValues(points, "line")).toEqual([12, 9]);
    expect(priceScaleValues(points, "gradient")).toEqual([12, 9]);
    expect(Math.min(...priceScaleValues(points, "candles"))).toBe(7);
    expect(Math.max(...priceScaleValues(points, "candles"))).toBe(15);
  });

  it("draws high-low wicks and open-close bodies with the supplied price transform", () => {
    const ctx = context();
    drawPriceBars(ctx as unknown as CanvasRenderingContext2D, points, (i) => 20 + i * 20, (value) => 100 - value * 5, plot);
    expect(ctx.moveTo.mock.calls).toEqual([[20, 25], [40, 30]]);
    expect(ctx.lineTo.mock.calls).toEqual([[20, 60], [40, 65]]);
    expect(ctx.fillRect.mock.calls).toEqual([[13.5, 40, 13, 10], [33.5, 40, 13, 15]]);
    expect(ctx.fillStyle).toBe("#C80000");
    expect(ctx.rect).toHaveBeenCalledWith(-6.5, 0, 113, 100); // endpoint bodies fit inside the reserved outer gutter
    expect(ctx.restore).toHaveBeenCalledOnce();
  });

  it("renders a visible doji in a scaled export and never invents candles from quote-only points", () => {
    const ctx = context();
    drawPriceBars(ctx as unknown as CanvasRenderingContext2D,
      [{ ...points[0], close: 10, y: 10 }, { x: 20, y: 11 }], (i) => 40 + i * 40, (value) => 200 - value * 10,
      { x: 0, y: 0, width: 200, height: 200 }, 2);
    expect(ctx.fillRect).toHaveBeenCalledOnce();
    expect(ctx.fillRect).toHaveBeenCalledWith(27, 100, 26, 2);
    expect(ctx.lineWidth).toBe(2);
  });
});
