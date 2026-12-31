import type { ChartBar } from "../series/chartSeries";
import { bollingerBands, relativeStrengthIndex } from "./chartIndicators";

/** Same-resolution historical bars are calculation-only; visible timestamps own the output. */
function indicatorInput(tier: ChartBar[], visible: ChartBar[], warmup: number): ChartBar[] {
  if (visible.length === 0) return [];
  const first = visible[0].time;
  return [...tier.filter((bar) => bar.time < first).slice(-warmup), ...visible];
}

export function visibleRsi(tier: ChartBar[], visible: ChartBar[], period = 14) {
  if (visible.length === 0) return [];
  return relativeStrengthIndex(indicatorInput(tier, visible, Math.max(period * 5, 70)), period)
    .filter((point) => point.x >= visible[0].time && point.x <= visible[visible.length - 1].time);
}

export function visibleBollinger(tier: ChartBar[], visible: ChartBar[], period = 20) {
  if (visible.length === 0) return { basis: [], upper: [], lower: [] };
  const bands = bollingerBands(indicatorInput(tier, visible, period - 1), period, 2);
  const within = (point: { x: number }) => point.x >= visible[0].time && point.x <= visible[visible.length - 1].time;
  return { basis: bands.basis.filter(within), upper: bands.upper.filter(within), lower: bands.lower.filter(within) };
}

export function rsiDomain(points: { y: number }[]): [number, number] {
  const values: number[] = [];
  for (const point of points) {
    if (Number.isFinite(point.y)) values.push(point.y);
  }
  if (values.every((value) => value >= 15 && value <= 85)) return [10, 90];
  const low = Math.min(15, ...values);
  const high = Math.max(85, ...values);
  return [Math.max(0, Math.floor((low - 3) / 5) * 5), Math.min(100, Math.ceil((high + 3) / 5) * 5)];
}
