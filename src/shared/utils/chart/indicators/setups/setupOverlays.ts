import type { ChartOverlay } from "@/shared/components/charts/render/model/types";
import type { ChartBar, ChartResolution, ChartSnapshot } from "../../series/chartSeriesTiers";
import type { PricePoint } from "../../axis/price/chartPriceStyle";
import { MARKET_UP } from "@/shared/support/theme/market/marketColors";
import { aggregateFiveMinutes, barCloseTime, validBars } from "./studyContext";
import { sniperV8 } from "./sniperV8";

interface SetupOverlayInputs {
  selected: ReadonlySet<string>;
  visible: PricePoint[];
  bars: ChartBar[];
  snapshot: ChartSnapshot;
  resolution: ChartResolution;
  fiveMinuteCandles: boolean;
}
/** Use the actual tier's full history before trimming paint output; range changes do not restart signals. */
export function setupOverlays({ selected, visible, bars, snapshot, resolution, fiveMinuteCandles }: SetupOverlayInputs): ChartOverlay[] {
  if (!selected.has("sniper") || !visible.length || !bars.length) return [];
  const from = visible[0].x, to = visible[visible.length - 1].x;
  const history = validBars([...snapshot.tiers[resolution].filter(bar => bar.time < bars[0].time), ...bars]);
  const aggregated = fiveMinuteCandles && resolution === "1m" ? aggregateFiveMinutes(history) : null;
  const source = aggregated?.length ? validBars([
    ...snapshot.tiers["5m"].filter(bar => bar.time < aggregated[0].time), ...aggregated,
  ]) : history;
  const interval = fiveMinuteCandles && resolution === "1m" ? "5m" : resolution;
  const completed = source.filter(bar => barCloseTime(bar, interval) <= snapshot.generatedAt && bar.time <= to);
  if (!completed.length) return [];
  const result: ChartOverlay[] = [];
  const common = { data: visible, sameScale: true, color: MARKET_UP, formatValue: (v: number) => `$${v.toFixed(2)}` };
  if (selected.has("sniper")) {
    const sniper = sniperV8(completed, snapshot.tiers["1d"], interval, snapshot.generatedAt);
    result.push({ ...common, label: "SNIP", study: { kind: "sniper",
      ribbon: sniper.ribbon.filter(point => point.time >= from && point.time <= to),
      activity: sniper.activity.filter(event => event.time >= from && event.time <= to),
      compressions: sniper.compressions.filter(run => run.end >= from && run.start <= to),
      levels: sniper.levels.filter(level => level.end >= from && level.start <= to),
      signals: sniper.signals.filter(signal => signal.time >= from && signal.time <= to) } });
  }
  return result;
}
