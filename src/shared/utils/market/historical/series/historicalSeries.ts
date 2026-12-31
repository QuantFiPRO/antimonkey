/**
 * Historical daily-move analytics.
 *
 * Pure functions only — no network, no clock reads except where a caller passes
 * `now` explicitly. Everything the Historical page ranks or reports flows through
 * here so it can be tested against synthetic series.
 */

export interface DailyBar {
  /** Session date in ET, "YYYY-MM-DD". */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SplitEvent {
  /** First session that trades at the post-split price, "YYYY-MM-DD". */
  date: string;
  /** 2-for-1 forward split => numerator 2, denominator 1. */
  numerator: number;
  denominator: number;
}

export interface DailyReturnRow {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  prevClose: number;
  /** Close-to-close percent change, e.g. -25.15 for -25.15%. */
  pctChange: number;
  volume: number;
  dollarVolume: number;
  /** Looks like an unadjusted split rather than a real move — excluded from ranks. */
  suspectSplit: boolean;
}

export interface RankedRow extends DailyReturnRow {
  rank: number;
}

export type MoveMode = "declines" | "gains" | "all";
export type HistoryWindow = "1Y" | "5Y" | "10Y" | "ALL";

const ET_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalize any timestamp to the ET session date it belongs to.
 *
 * InfluxDB stores midnight ET as UTC ("2026-08-11T04:00:00Z"); Yahoo stamps daily
 * bars at the 09:30 ET open. Converting through America/New_York lands both on the
 * correct calendar session, and keeps DST from shifting bars across midnight.
 */
export function toSessionDate(value: string): string {
  if (!value) return "";
  if (DATE_ONLY.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return ET_DATE_FMT.format(parsed);
}

/** Chart-snapshot daily bars, dated by the same ET session key the dashboard uses. */
export function dailyBarsFromEpoch(
  bars: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
): DailyBar[] {
  const out: DailyBar[] = [];
  for (const bar of bars) {
    if (!Number.isFinite(bar.time) || !Number.isFinite(bar.close) || bar.close <= 0) continue;
    const date = ET_DATE_FMT.format(new Date(bar.time));
    if (!DATE_ONLY.test(date)) continue;
    out.push({
      date,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
      volume: bar.volume,
    });
  }
  return out;
}

function isUsableBar(bar: DailyBar | undefined): bar is DailyBar {
  return (
    !!bar &&
    DATE_ONLY.test(bar.date) &&
    Number.isFinite(bar.close) &&
    bar.close > 0
  );
}

/**
 * Union two daily series by session date, sorted ascending and deduplicated.
 *
 * `live` wins on conflict: it carries the in-progress session InfluxDB has not
 * ingested yet, and any same-day revision from the fresher source.
 */
export function mergeDailyBars(primary: DailyBar[], live: DailyBar[] = []): DailyBar[] {
  const byDate = new Map<string, DailyBar>();
  for (const bar of primary) {
    if (isUsableBar(bar)) byDate.set(bar.date, bar);
  }
  for (const bar of live) {
    if (isUsableBar(bar)) byDate.set(bar.date, bar);
  }
  return Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Back-adjust bars that predate a split so the whole series is on one price basis.
 *
 * The ingest job writes Yahoo's *raw* close for a rolling 10-day window on top of
 * unadjusted history, so a split would otherwise leave one fabricated move at the
 * boundary. Applying the correction here keeps the stored series untouched.
 */
export function applySplitAdjustments(bars: DailyBar[], splits: SplitEvent[]): DailyBar[] {
  const valid = splits.filter(
    (s) =>
      DATE_ONLY.test(s.date) &&
      Number.isFinite(s.numerator) &&
      Number.isFinite(s.denominator) &&
      s.numerator > 0 &&
      s.denominator > 0 &&
      s.numerator !== s.denominator
  );
  if (valid.length === 0) return bars.map((b) => ({ ...b }));

  return bars.map((bar) => {
    // Every split effective *after* this bar still has to be divided out of it.
    let factor = 1;
    for (const split of valid) {
      if (split.date > bar.date) factor *= split.numerator / split.denominator;
    }
    if (factor === 1) return { ...bar };
    return {
      ...bar,
      open: bar.open / factor,
      high: bar.high / factor,
      low: bar.low / factor,
      close: bar.close / factor,
      volume: Math.round(bar.volume * factor),
    };
  });
}

/**
 * Split ratios a real corporate action would produce. 3:2 (1.5) is deliberately
 * excluded — an exact -33.3% session is entirely ordinary for a sub-dollar
 * microcap (UAMY printed one on 2000-07-05 under fractional pricing) and would
 * be a false positive.
 */
const COMMON_SPLIT_RATIOS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100];
const RATIO_TOLERANCE = 0.005;
const VOLUME_LOOKBACK = 20;
const VOLUME_ELEVATION = 1.5;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function matchesSplitRatio(ratio: number): boolean {
  return COMMON_SPLIT_RATIOS.some((k) => Math.abs(ratio - k) / k <= RATIO_TOLERANCE);
}

/**
 * Flag jumps that look like an unadjusted split the split feed did not report.
 *
 * Requires both a near-exact clean split ratio *and* unremarkable volume — a real
 * crash or squeeze of that size always trades heavy, a repricing does not. Returns
 * the set of affected session dates; callers exclude them from ranks but still show
 * them, so nothing is silently dropped.
 */
export function detectSuspectSplits(bars: DailyBar[]): Set<string> {
  const suspects = new Set<string>();
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1];
    const bar = bars[i];
    if (!(prev.close > 0) || !(bar.close > 0)) continue;

    const drop = prev.close / bar.close; // 2:1 forward split, unadjusted => 2
    const jump = bar.close / prev.close; // 1:10 reverse split, unadjusted => 10
    if (!matchesSplitRatio(drop) && !matchesSplitRatio(jump)) continue;

    const priorVolumes: number[] = [];
    for (let j = Math.max(0, i - VOLUME_LOOKBACK); j < i; j++) {
      const volume = bars[j].volume;
      if (Number.isFinite(volume) && volume > 0) priorVolumes.push(volume);
    }
    const typical = median(priorVolumes);
    // No volume history to judge against — treat the clean ratio as enough.
    if (typical > 0 && bar.volume > typical * VOLUME_ELEVATION) continue;

    suspects.add(bar.date);
  }
  return suspects;
}

/**
 * Close-to-close daily returns over a chronological series.
 *
 * The first bar has no predecessor and is omitted; so is any bar whose previous
 * close is missing or non-positive, which would make the percentage meaningless.
 */
export function computeDailyReturns(
  bars: DailyBar[],
  suspectDates: Set<string> = new Set()
): DailyReturnRow[] {
  const ordered = mergeDailyBars(bars);
  const rows: DailyReturnRow[] = [];
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const bar = ordered[i];
    if (!(prev.close > 0)) continue;
    const volume = Number.isFinite(bar.volume) && bar.volume > 0 ? bar.volume : 0;
    rows.push({
      date: bar.date,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
      prevClose: prev.close,
      pctChange: ((bar.close - prev.close) / prev.close) * 100,
      volume,
      dollarVolume: bar.close * volume,
      suspectSplit: suspectDates.has(bar.date),
    });
  }
  return rows;
}
