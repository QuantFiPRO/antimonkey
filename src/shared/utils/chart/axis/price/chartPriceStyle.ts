import type { ChartBar } from "../../series/chartSeries";
import type { TimeRange } from "../../../../support/model/types";
import { MARKET_DOWN, MARKET_UP } from "../../../../support/theme/market/marketColors";
import { tradingDateKey, tradingSegment } from "../../../market/sessions/tradingSessions";
import type { QuoteData } from "../../../../support/model/types";

export type ChartPriceStyle = "gradient" | "line" | "candles";

export interface PricePoint {
  x: number;
  y: number;
  hl?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
}
/** A regular quote can extend the line only at its genuine, fresh observation time. */
export function appendFreshQuote(points: PricePoint[], quote: Pick<QuoteData, "price" | "timestamp"> | null, now: number, requireSameSession = true): PricePoint[] {
  const last = points[points.length - 1], time = quote?.timestamp;
  if (!last || !time || !Number.isFinite(time) || !quote || !Number.isFinite(quote.price) || !(quote.price > 0)
    || time <= last.x || time > now || now - time > 2 * 60_000
    || tradingSegment(time) !== "regular" || (requireSameSession && tradingDateKey(time) !== tradingDateKey(last.x))) return points;
  return [...points, { x: time, y: quote.price }];
}

export function pricePointsFromBars(bars: readonly ChartBar[]): PricePoint[] {
  return bars.map(({ time, open, high, low, close }) => ({ x: time, y: close, open, high, low, close }));
}

/** Five-minute 1D candles combine observations; their bodies/wicks are never invented. */
export function pricePointsForStyle(bars: readonly ChartBar[], style: ChartPriceStyle, range: TimeRange): PricePoint[] {
  if (range !== "1D" || style !== "candles") return pricePointsFromBars(bars);
  const buckets = new Map<number, ChartBar>();
  for (const bar of [...bars].sort((a, b) => a.time - b.time)) {
    const time = Math.floor(bar.time / 300_000) * 300_000;
    const current = buckets.get(time);
    if (current) {
      current.high = Math.max(current.high, bar.high);
      current.low = Math.min(current.low, bar.low);
      current.close = bar.close;
      current.volume += bar.volume;
    } else buckets.set(time, { ...bar, time });
  }
  return pricePointsFromBars([...buckets.values()]);
}

export function hasOhlc(point: PricePoint): point is PricePoint & Required<Pick<PricePoint, "open" | "high" | "low" | "close">> {
  return [point.open, point.high, point.low, point.close].every((value) => value != null && Number.isFinite(value));
}

/** The opening five-minute bar can render before a second candle exists. */
export function canRenderPriceSeries(data: readonly PricePoint[], style: ChartPriceStyle): boolean {
  return data.length >= 2 || (data.length === 1 && style === "candles" && hasOhlc(data[0]));
}

/** Candle wicks must fit the scale even when every close sits in a tight band. */
export function priceScaleValues(data: readonly PricePoint[], style: ChartPriceStyle): number[] {
  return data.flatMap((point) => style === "candles" && hasOhlc(point)
    ? [point.low, point.high, point.open, point.close]
    : [point.y]);
}

/** Shared by the screen canvas and 4K export, using the same price/time transforms. */
export function drawPriceBars(
  ctx: CanvasRenderingContext2D,
  data: readonly PricePoint[],
  toX: (index: number) => number,
  toY: (value: number) => number,
  plot: { x: number; y: number; width: number; height: number },
  scale = 1,
  spacingHint?: number,
): void {
  const xs = data.map((_, index) => toX(index));
  let spacing = spacingHint ?? plot.width;
  for (let i = 1; spacingHint == null && i < xs.length; i++) {
    const gap = xs[i] - xs[i - 1];
    if (gap > 0) spacing = Math.min(spacing, gap);
  }
  const width = Math.max(scale, Math.min(spacing * 0.65, 18 * scale));
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x - width / 2, plot.y, plot.width + width, plot.height);
  ctx.clip();
  ctx.lineWidth = scale;
  ctx.setLineDash([]);
  for (let i = 0; i < data.length; i++) {
    const point = data[i];
    // A quote alone cannot supply a candle's open, high or low.
    if (!hasOhlc(point)) continue;
    const x = xs[i];
    const openY = toY(point.open);
    const closeY = toY(point.close);
    ctx.strokeStyle = ctx.fillStyle = point.close >= point.open ? MARKET_UP : MARKET_DOWN;
    ctx.beginPath();
    ctx.moveTo(x, toY(point.high));
    ctx.lineTo(x, toY(point.low));
    ctx.stroke();
    ctx.fillRect(x - width / 2, Math.min(openY, closeY), width, Math.max(scale, Math.abs(closeY - openY)));
  }
  ctx.restore();
}
