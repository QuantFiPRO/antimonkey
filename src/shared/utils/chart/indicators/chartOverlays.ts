import { MA_COLORS, MA_WINDOWS, maOverlayId } from "@/shared/components/charts/controls/settings/MovingAverageMenu";
import type { ChartOverlay } from "@/shared/components/charts/render/model/types";
import type { ChartBar, ChartResolution, ChartSnapshot } from "../series/chartSeriesTiers";
import { setupOverlays } from "./setups/setupOverlays";
import { sessionVwap } from "./chartIndicators";
import { cupHandleOverlays } from "./patterns/cupHandleOverlays";
import { cupHandleAvailable } from "./patterns/cupHandleAvailability";
import type { TimeRange } from "@/shared/support/model/types";
import { rsiDomain, visibleBollinger, visibleRsi } from "./chartIndicatorWindow";
import { dailyMovingAverageAt, etSessionKey, exponentialMovingAverage, simpleMovingAverage, type SeriesPoint } from "./moving/movingAverages";

const DAY_MS = 86_400_000;
type FormatValue = ChartOverlay["formatValue"];

interface VolumeOverlayInputs {
  bars: readonly ChartBar[];
  dailyBars: readonly ChartBar[];
  intraday: boolean;
  color: string;
  formatValue: FormatValue;
  /** Stitched window: finer bars from here on are summed per session to match the daily head. */
  seam?: number;
}

function sessionTotals(bars: readonly ChartBar[], seam: number): ChartBar[] {
  const result: ChartBar[] = [];
  let key = "";
  for (const bar of bars) {
    const next = bar.time >= seam ? etSessionKey(bar.time) : "";
    if (next && next === key) result[result.length - 1].volume += bar.volume;
    else result.push({ ...bar });
    key = next;
  }
  return result;
}

export function volumeOverlay({ bars: input, dailyBars, intraday, color, formatValue, seam }: VolumeOverlayInputs): ChartOverlay | null {
  const bars = seam === undefined ? input : sessionTotals(input, seam);
  if (bars.length < 2) return null;
  const data = bars.map(({ time, volume }): { x: number; y: number; hl?: number } => ({ x: time, y: volume }));
  if (!intraday) {
    // Daily bars can use earlier daily observations. Other resolutions use only their own bars.
    const span = (data[data.length - 1].x - data[0].x) / (data.length - 1);
    const lookback = span >= DAY_MS * 0.65 && span <= DAY_MS * 2.1
      ? dailyBars.filter(bar => bar.time < data[0].x).map(bar => ({ x: bar.time, y: bar.volume }))
      : [];
    const series = [...lookback, ...data];
    const prefix = new Float64Array(series.length + 1);
    for (let i = 0; i < series.length; i++) prefix[i + 1] = prefix[i] + series[i].y;
    const firstAtOrAfter = (timestamp: number) => {
      let low = 0;
      let high = series.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (series[middle].x < timestamp) low = middle + 1;
        else high = middle;
      }
      return low;
    };
    for (const [index, bar] of data.entries()) {
      const end = lookback.length + index;
      let multiple = Infinity;
      // A spike must beat all three trailing averages, each with at least three earlier bars.
      for (const days of [30, 60, 90]) {
        const start = firstAtOrAfter(bar.x - days * DAY_MS);
        const count = end - start;
        const average = count >= 3 ? (prefix[end] - prefix[start]) / count : 0;
        multiple = Math.min(multiple, average > 0 ? bar.y / average : 0);
      }
      bar.hl = multiple >= 6 ? 3 : multiple >= 4 ? 2 : multiple >= 2.5 ? 1 : 0;
    }
  }
  const scale = intraday ? intradayVolumeScale(data) : null;
  return {
    ...scale,
    data,
    color,
    label: "Volume",
    aggregateTooltipByDay: !intraday,
    axisLabel: "VOL",
    formatValue,
    style: "bars",
    behindPrice: true,
    hideAxisTitle: true,
    domain: scale?.domain ?? [0, Math.max(...data.map(bar => bar.y)) * 1.08],
  };
}

/**
 * One closing-auction print can be 100× a normal minute, so a max-based scale
 * flattens every other 1D bar. Typical minutes fill the lower third of the
 * plot; outliers stop at the cap and are tiered brighter instead.
 */
export function intradayVolumeScale(data: { y: number; hl?: number }[]) {
  const sorted = data.map(point => point.y).filter(value => value > 0).sort((a, b) => a - b);
  if (sorted.length < 10) return null;
  const at = (fraction: number) => sorted[Math.floor(fraction * (sorted.length - 1))];
  const median = at(0.5), cap = Math.max(at(0.98), median * 3);
  for (const point of data) {
    const multiple = point.y / median;
    point.hl = multiple >= 12 ? 3 : multiple >= 6 ? 2 : multiple >= 3 ? 1 : 0;
  }
  return { domain: [0, cap / 0.32] as [number, number], barCap: cap * 1.25, barAlphas: ["5C", "80", "A6", "D9"] };
}

interface MovingAverageInputs {
  selected: ReadonlySet<string>;
  visible: SeriesPoint[];
  daily: SeriesPoint[];
  base: SeriesPoint[];
  formatValue: FormatValue;
}

export function movingAverageOverlays({ selected, visible, daily, base, formatValue }: MovingAverageInputs): ChartOverlay[] {
  const overlays: ChartOverlay[] = [];
  if (visible.length < 2) return overlays;
  const fromX = visible[0].x;
  for (const window of MA_WINDOWS) {
    if (!selected.has(maOverlayId("dma", window)) || daily.length === 0) continue;
    const data = dailyMovingAverageAt(visible, daily, window);
    if (data.length >= 2) {
      overlays.push({ data, color: MA_COLORS.dma[window], label: window + " DMA", formatValue, sameScale: true });
    }
  }
  for (const window of MA_WINDOWS) {
    if (selected.has(maOverlayId("sma", window))) {
      const data = simpleMovingAverage(base, window, fromX);
      if (data.length >= 2) {
        overlays.push({ data, color: MA_COLORS.sma[window], label: window + " SMA", formatValue, sameScale: true });
      }
    }
    if (selected.has(maOverlayId("ema", window))) {
      const data = exponentialMovingAverage(base, window, fromX);
      if (data.length >= 2) {
        overlays.push({ data, color: MA_COLORS.ema[window], label: window + " EMA", formatValue, sameScale: true });
      }
    }
  }
  return overlays;
}

interface OscillatorOverlayInputs {
  tier: ChartBar[];
  bars: ChartBar[];
  active: { bb: boolean; rsi: boolean };
  colors: { bb: string; bbBasis: string; rsi: string };
  formatValue: FormatValue;
  resolution?: ChartResolution;
}

const RSI_BASIS: Record<ChartResolution, string> = { "1m": "1-MIN", "5m": "5-MIN", "15m": "15-MIN", "1h": "HOURLY", "1d": "DAILY" };
/** Names the bars the RSI reads, so "which RSI?" is answered on the chart itself. */
export function rsiLaneLabel(resolution?: ChartResolution) {
  return resolution ? `RSI 14 · ${RSI_BASIS[resolution]}` : "RSI 14";
}

export function oscillatorOverlays({ tier, bars, active, colors, formatValue, resolution }: OscillatorOverlayInputs): ChartOverlay[] {
  const overlays: ChartOverlay[] = [];
  if (active.bb) {
    const bands = visibleBollinger(tier, bars);
    if (bands.basis.length >= 2) {
      const line = { formatValue, sameScale: true, showFill: false, lineWidth: 1 };
      overlays.push(
        { ...line, data: bands.upper, color: colors.bb, label: "BB Upper", dashed: false },
        { ...line, data: bands.lower, color: colors.bb, label: "BB Lower", dashed: false },
        { ...line, data: bands.basis, color: colors.bbBasis, label: "BB 20", dashed: true },
      );
    }
  }
  if (active.rsi) {
    const data = visibleRsi(tier, bars);
    if (data.length >= 2) {
      overlays.push({
        data,
        color: colors.rsi,
        label: "RSI",
        axisLabel: rsiLaneLabel(resolution),
        formatValue: value => value.toFixed(1),
        formatAxisValue: value => value.toFixed(0),
        lane: true,
        domain: rsiDomain(data),
        refLines: [15, 30, 70, 85],
        laneWeight: 3,
        showFill: false,
        lineWidth: 1.6,
        lastValueTag: true,
      });
    }
  }
  return overlays;
}

interface PriceStudyInputs extends MovingAverageInputs {
  chartRange: TimeRange;
  snapshot: ChartSnapshot;
  resolution: ChartResolution;
  fiveMinuteCandles: boolean;
  bars: ChartBar[];
  tier: ChartBar[];
  maAvailable: boolean;
  intradayRefsAvailable: boolean;
  active: OscillatorOverlayInputs["active"];
  colors: OscillatorOverlayInputs["colors"] & { vwap: string };
}

export function appendPriceStudies(result: ChartOverlay[], options: PriceStudyInputs): void {
  const { bars, tier, selected, maAvailable, intradayRefsAvailable, active, colors, formatValue } = options;
  if (maAvailable) result.push(...movingAverageOverlays(options));
  if (selected.has("cup-handle") && cupHandleAvailable(options.chartRange, bars.length)) result.push(...cupHandleOverlays(bars, formatValue));
  if (intradayRefsAvailable && selected.has("vwap")) {
    const data = sessionVwap(bars);
    if (data.length >= 2) result.push({ data, color: colors.vwap, label: "VWAP", formatValue, sameScale: true, showFill: false });
  }
  // A stitched 2Y/3Y window leads with daily bars; oscillators and setups read only the resolution's own bars.
  const own = tier.length ? bars.filter(bar => bar.time >= tier[0].time) : bars;
  result.push(...oscillatorOverlays({ tier, bars: own, active, colors, formatValue, resolution: options.resolution }));
  const setupSelected = selected;
  result.push(...setupOverlays({ ...options, selected: setupSelected, bars: own }));
}
