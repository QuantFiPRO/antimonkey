import type { OHLCVPoint } from "../../../../../support/model/types";
import { applySplitAdjustments, mergeDailyBars, toSessionDate, trailingRangePosition, type DailyBar, type RangePosition, type SplitEvent } from "../../../historical/historical";

export interface RecordPriceBar extends DailyBar {
  range52w: RangePosition | null;
}

/** One split-adjusted session series for date-linked records, using Historical's
 * trailing-session range. Compute before looking up a record to avoid lookahead. */
export function recordPriceHistory(stored: OHLCVPoint[], recent: OHLCVPoint[], splits: SplitEvent[]): RecordPriceBar[] {
  const toBars = (points: OHLCVPoint[]): DailyBar[] => points.map(point => ({
    date: toSessionDate(point.time), open: point.open, high: point.high,
    low: point.low, close: point.close, volume: point.volume,
  }));
  const bars = applySplitAdjustments(mergeDailyBars(toBars(stored), toBars(recent)), splits);
  const ranges = trailingRangePosition(bars);
  return bars.map((bar, index) => ({ ...bar, range52w: ranges[index] }));
}
