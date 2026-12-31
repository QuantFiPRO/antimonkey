import {
  applySplitAdjustments, computeDailyReturns, detectSuspectSplits, enrichRows, mergeDailyBars, withRollingVolume,
  type DailyBar, type HistoricalRow, type SplitEvent,
} from "../historical";
import { applyOhlcRepairs, resolveMarketCaps, type HistoricalBackfill, type MarketCapEstimate, type ShareObservation } from "./historicalMarketCap";

/** `rangeNote` explains an unavailable range when the session did trade. */
export type DisplayHistoricalRow = HistoricalRow & MarketCapEstimate & { rangeNote?: string };

interface HistoricalRowsInput {
  storedBars: DailyBar[];
  liveBars: DailyBar[];
  splits: SplitEvent[];
  observations: readonly ShareObservation[];
  backfill: HistoricalBackfill | null;
}

const NO_ESTIMATE: MarketCapEstimate = { marketCap: null, marketCapChange: null, sharesDate: null, shares: null };

/**
 * Every session the Historical table shows, chronological. Recovered ranges are
 * applied to the raw bars first; caps are read from the persisted backfill and
 * only computed for sessions it does not hold (newer, or revised since).
 */
export function buildHistoricalRows({ storedBars, liveBars, splits, observations, backfill }: HistoricalRowsInput): DisplayHistoricalRow[] {
  const raw = applyOhlcRepairs(mergeDailyBars(storedBars, liveBars), backfill?.ohlcRepairs ?? []);
  const adjusted = applySplitAdjustments(raw, splits);
  const suspects = detectSuspectSplits(adjusted);
  const enriched = enrichRows(withRollingVolume(computeDailyReturns(adjusted, suspects)));
  const caps = resolveMarketCaps(raw, { observations, splits, persisted: backfill?.caps, suspectDates: suspects });
  const byDate = new Map(raw.map((bar, index) => [bar.date, caps[index]]));
  const notes = new Map((backfill?.rangeNotes ?? []).map(note => [note.date, note.note]));
  return enriched.map(row => {
    const rangeNote = row.rangePct === null ? notes.get(row.date) : undefined;
    return { ...row, ...(byDate.get(row.date) ?? NO_ESTIMATE), ...(rangeNote ? { rangeNote } : {}) };
  });
}
