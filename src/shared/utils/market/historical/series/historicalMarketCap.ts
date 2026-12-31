import type { SplitEvent } from "./historicalSeries";

/**
 * A dated count of common shares outstanding, net of treasury stock. `period-end`
 * comes from a balance sheet; `cover` is the count a filing's cover page states
 * as of its own date.
 */
export interface ShareObservation {
  date: string;
  shares: number;
  kind?: string;
  form?: string;
  accession?: string;
}

export interface MarketCapEstimate {
  marketCap: number | null;
  marketCapChange: number | null;
  sharesDate: string | null;
  shares: number | null;
}

/** One persisted session: date, raw close, shares in force, their observation date, cap, change from the prior session. */
export type PersistedCapRow = readonly [string, number, number, string, number, number | null];

/**
 * A stored flat bar with a sourced range. Without `volume`, cent rounding
 * collapsed a traded session's high and low. With `volume`, the stored bar is a
 * zero-volume carry of the previous close, but an independent feed shows trades.
 */
export interface OhlcRepair { date: string; high: number; low: number; close: number; volume?: number }

/** Why a session's range is unavailable when the reason is not "no trades". */
export interface RangeNote { date: string; note: string }

export interface HistoricalBackfill {
  caps: readonly PersistedCapRow[];
  ohlcRepairs: readonly OhlcRepair[];
  rangeNotes: readonly RangeNote[];
}

interface Bar { date: string; close: number }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Stored closes carry cents; the recovered range must agree with them to the rounding. */
const ROUNDING = 0.005 + 1e-9;

function usableSplits(splits: readonly SplitEvent[]): SplitEvent[] {
  return splits
    .filter(split => DATE.test(split.date) && split.numerator > 0 && split.denominator > 0 && split.numerator !== split.denominator)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The share count in force on each (ascending) date: the latest observation on or
 * before it, carried forward, and multiplied through any split that took effect
 * after that observation, so a pre-split count never meets a post-split price.
 */
export function sharesInForce(
  dates: readonly string[],
  observations: readonly ShareObservation[],
  splits: readonly SplitEvent[] = [],
): ({ shares: number; date: string } | null)[] {
  const counts = observations
    .filter(row => DATE.test(row.date) && Number.isFinite(row.shares) && row.shares > 0)
    .slice().sort((a, b) => a.date.localeCompare(b.date));
  const effective = usableSplits(splits);
  let index = -1;
  return dates.map(date => {
    while (index + 1 < counts.length && counts[index + 1].date <= date) index++;
    if (index < 0) return null;
    const basis = counts[index];
    const factor = effective.reduce(
      (product, split) => (split.date > basis.date && split.date <= date ? product * (split.numerator / split.denominator) : product), 1);
    return { shares: Math.round(basis.shares * factor), date: basis.date };
  });
}

interface ResolveOptions {
  observations: readonly ShareObservation[];
  splits?: readonly SplitEvent[];
  /** Backfilled sessions, reused wherever their close still matches the bar. */
  persisted?: readonly PersistedCapRow[];
  /** Possible unreported splits; only sessions outside the backfill are withheld for them. */
  suspectDates?: ReadonlySet<string>;
}

/** Yahoo's live closes carry float32 noise (2.9800000190734863 for a stored 2.98); a real revision moves at least a cent. */
const sameClose = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a));

/**
 * Estimated market cap for each chronological raw (unadjusted) bar: session close
 * x shares in force. Backfilled sessions are read, not recomputed; a session that
 * is newer than the backfill, or whose close was revised, is computed the same
 * way. The daily change is always this session's cap less the previous one's.
 */
export function resolveMarketCaps(rawBars: readonly Bar[], options: ResolveOptions): MarketCapEstimate[] {
  const saved = new Map((options.persisted ?? []).map(row => [row[0], row]));
  const counts = sharesInForce(rawBars.map(bar => bar.date), options.observations, options.splits);
  let previous: number | null = null;
  return rawBars.map((bar, index) => {
    const row = saved.get(bar.date);
    const count = counts[index];
    let estimate: Omit<MarketCapEstimate, "marketCapChange">;
    if (row && sameClose(row[1], bar.close)) {
      estimate = { marketCap: row[4], shares: row[2], sharesDate: row[3] };
    } else {
      const priced = count && Number.isFinite(bar.close) && bar.close > 0 && !options.suspectDates?.has(bar.date);
      estimate = { marketCap: priced ? Math.round(count.shares * bar.close) : null, shares: count?.shares ?? null, sharesDate: count?.date ?? null };
    }
    const marketCapChange = estimate.marketCap !== null && previous !== null ? estimate.marketCap - previous : null;
    previous = estimate.marketCap;
    return { ...estimate, marketCapChange };
  });
}

const isCapRow = (row: unknown): row is PersistedCapRow => Array.isArray(row) && row.length === 6
  && typeof row[0] === "string" && DATE.test(row[0]) && [1, 2, 4].every(index => typeof row[index] === "number")
  && typeof row[3] === "string" && (row[5] === null || typeof row[5] === "number");
const isRepair = (row: unknown): row is OhlcRepair => {
  const value = row as Partial<OhlcRepair> | null;
  return !!value && typeof value.date === "string" && [value.high, value.low, value.close].every(Number.isFinite)
    && (value.volume === undefined || (Number.isInteger(value.volume) && value.volume > 0));
};
const isNote = (row: unknown): row is RangeNote => {
  const value = row as Partial<RangeNote> | null;
  return !!value && typeof value.date === "string" && DATE.test(value.date) && typeof value.note === "string";
};

/** Accept a persisted backfill file for `symbol` only if every row has the expected shape. */
export function validateHistoricalBackfill(value: unknown, symbol: string): HistoricalBackfill | null {
  const file = value as { symbol?: unknown; caps?: unknown; ohlcRepairs?: unknown; rangeNotes?: unknown } | null;
  if (!file || file.symbol !== symbol || !Array.isArray(file.caps) || !Array.isArray(file.ohlcRepairs) || !Array.isArray(file.rangeNotes)) return null;
  if (!file.caps.every(isCapRow) || !file.ohlcRepairs.every(isRepair) || !file.rangeNotes.every(isNote)) return null;
  return { caps: file.caps, ohlcRepairs: file.ohlcRepairs, rangeNotes: file.rangeNotes };
}

/**
 * Restore a sourced intraday range to sessions whose stored high and low are
 * still identical, so a revised bar is never overwritten. A rounding repair
 * needs the stored close to agree with the source to the cent; a traded-session
 * repair needs a stored zero-volume bar whose carried close lies in the sourced
 * range, and restores that session's sourced volume with it. The stored close
 * is kept either way.
 */
export function applyOhlcRepairs<T extends { date: string; high: number; low: number; close: number; volume: number }>(
  bars: readonly T[],
  repairs: readonly OhlcRepair[],
): T[] {
  if (repairs.length === 0) return bars.slice();
  const byDate = new Map(repairs.map(repair => [repair.date, repair]));
  return bars.map(bar => {
    const repair = byDate.get(bar.date);
    if (!repair || bar.high !== bar.low || !(repair.high >= repair.low)) return bar;
    if (repair.volume === undefined) {
      return repair.high === repair.low || Math.abs(bar.close - repair.close) > ROUNDING ? bar : { ...bar, high: repair.high, low: repair.low };
    }
    const carried = bar.volume === 0 && bar.close >= repair.low - ROUNDING && bar.close <= repair.high + ROUNDING;
    return carried ? { ...bar, high: repair.high, low: repair.low, volume: repair.volume } : bar;
  });
}
