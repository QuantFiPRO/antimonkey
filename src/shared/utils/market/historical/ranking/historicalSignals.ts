import type { DailyReturnRow } from "../series/historicalSeries";

export interface RollingVolumeRow extends DailyReturnRow {
  /** Trailing average daily volume, inclusive of this session. 0 = window incomplete. */
  avgVolume5: number;
  avgVolume15: number;
  avgVolume30: number;
}

/**
 * Attach trailing 5/15/30-session average volume to each row.
 *
 * A window is only reported once it is complete — a "30-day average" built from
 * four sessions would read as a real number while meaning nothing. Incomplete
 * windows come back as 0 so the table can render them blank.
 */
export function withRollingVolume(rows: DailyReturnRow[]): RollingVolumeRow[] {
  // Prefix sums keep this O(n) over the full 6.6k-session history.
  const prefix = new Array<number>(rows.length + 1).fill(0);
  for (let i = 0; i < rows.length; i++) prefix[i + 1] = prefix[i] + rows[i].volume;

  const average = (endIndex: number, size: number) =>
    endIndex + 1 < size ? 0 : (prefix[endIndex + 1] - prefix[endIndex + 1 - size]) / size;

  return rows.map((row, i) => ({
    ...row,
    avgVolume5: average(i, 5),
    avgVolume15: average(i, 15),
    avgVolume30: average(i, 30),
  }));
}

export type MoveTone = "up" | "down" | "flat";

export interface HistoricalRow extends RollingVolumeRow {
  /** Length of the consecutive same-direction run ending at this session. */
  streak: number;
  streakTone: MoveTone;
  /**
   * Session high-low expressed against the previous close, in percent. 0 is a
   * real single-price session; null means the session has no high or low to
   * measure (no shares traded) or the bar is missing one.
   */
  rangePct: number | null;
  /** Volume as a multiple of the trailing 30-session average. 0 = not computable. */
  volumeMultiple: number;
  /** Move measured against the prior window's own volatility. null = window incomplete. */
  zScore: number | null;
  /**
   * Where the close sat in the trailing 52-week high–low range: `position` 0
   * (at the low) to 1 (at the high). null when the window has no range.
   */
  range52w: RangePosition | null;
}

export interface RangePosition {
  position: number;
  low: number;
  high: number;
}

/** Sessions in the trailing 52-week window. */
const RANGE_52W_SESSIONS = 252;

/**
 * Position of each close within the high–low range of the trailing
 * `window` sessions, the session itself included. Early in a symbol's history
 * the window is whatever has traded so far. Sliding max/min run on monotonic
 * deques, so the whole history is O(n).
 */
export function trailingRangePosition(
  bars: { high: number; low: number; close: number }[],
  window: number = RANGE_52W_SESSIONS,
): (RangePosition | null)[] {
  const highs = bars.map((bar) => Math.max(bar.high > 0 ? bar.high : bar.close, bar.close));
  const lows = bars.map((bar) => Math.min(bar.low > 0 ? bar.low : bar.close, bar.close));
  const maxQ: number[] = [];
  const minQ: number[] = [];
  const out: (RangePosition | null)[] = [];
  for (let i = 0; i < bars.length; i++) {
    while (maxQ.length > 0 && highs[maxQ[maxQ.length - 1]] <= highs[i]) maxQ.pop();
    maxQ.push(i);
    while (minQ.length > 0 && lows[minQ[minQ.length - 1]] >= lows[i]) minQ.pop();
    minQ.push(i);
    const start = i - window + 1;
    while (maxQ[0] < start) maxQ.shift();
    while (minQ[0] < start) minQ.shift();
    const hi = highs[maxQ[0]];
    const lo = lows[minQ[0]];
    out.push(
      hi > lo
        ? { position: Math.max(0, Math.min(1, (bars[i].close - lo) / (hi - lo))), low: lo, high: hi }
        : null,
    );
  }
  return out;
}

/** Direction of a move as it will be displayed — -0.004% prints "-0.00%", so it is flat. */
export function moveTone(pctChange: number): MoveTone {
  const shown = Number(pctChange.toFixed(2));
  return shown > 0 ? "up" : shown < 0 ? "down" : "flat";
}

const Z_SCORE_WINDOW = 30;
export const SIGMA_OUTLIER = 3;

/**
 * Add streaks, intraday range, volume multiple, and a return z-score.
 *
 * The z-score window ends on the *previous* session: measuring a move against a
 * window that already contains it drags sigma toward the move itself and buries
 * exactly the outliers worth seeing.
 */
export function enrichRows(
  rows: RollingVolumeRow[],
  zWindow: number = Z_SCORE_WINDOW
): HistoricalRow[] {
  // Prefix sums make the rolling mean/variance O(1) per row.
  const sum = new Array<number>(rows.length + 1).fill(0);
  const sumSq = new Array<number>(rows.length + 1).fill(0);
  for (let i = 0; i < rows.length; i++) {
    sum[i + 1] = sum[i] + rows[i].pctChange;
    sumSq[i + 1] = sumSq[i] + rows[i].pctChange * rows[i].pctChange;
  }

  const out: HistoricalRow[] = [];
  let streak = 0;
  let previousTone: MoveTone | null = null;
  const range52w = trailingRangePosition(rows);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const tone = moveTone(row.pctChange);
    streak = tone === previousTone ? streak + 1 : 1;
    previousTone = tone;

    let zScore: number | null = null;
    if (i >= zWindow) {
      const windowSum = sum[i] - sum[i - zWindow];
      const windowSumSq = sumSq[i] - sumSq[i - zWindow];
      const mean = windowSum / zWindow;
      const variance = Math.max(0, (windowSumSq - zWindow * mean * mean) / (zWindow - 1));
      const sd = Math.sqrt(variance);
      if (sd > 0) zScore = (row.pctChange - mean) / sd;
    }

    out.push({
      ...row,
      streak,
      streakTone: tone,
      rangePct: row.prevClose > 0 && row.volume > 0 && row.low > 0 && row.high >= row.low
        ? ((row.high - row.low) / row.prevClose) * 100
        : null,
      volumeMultiple: row.avgVolume30 > 0 ? row.volume / row.avgVolume30 : 0,
      zScore,
      range52w: range52w[i],
    });
  }

  return out;
}

/**
 * Emphasis level for a cell: 0 = unremarkable (stays gray), 3 = extreme.
 *
 * The table's rule is that colour means "notable" — every ramp below is chosen so
 * an ordinary session renders neutral and only genuine outliers pull the eye.
 */
export type Tier = 0 | 1 | 2 | 3;

/** Magnitude of a daily move, in percent. */
export function moveTier(pctChange: number): Tier {
  const magnitude = Math.abs(pctChange);
  if (magnitude >= 15) return 3;
  if (magnitude >= 8) return 2;
  if (magnitude >= 3) return 1;
  return 0;
}

/** Intraday high-low range, in percent of the previous close. */
export function rangeTier(rangePct: number | null): Tier {
  if (rangePct === null) return 0;
  if (rangePct >= 30) return 3;
  if (rangePct >= 18) return 2;
  if (rangePct >= 10) return 1;
  return 0;
}

/** Volume as a multiple of its own trailing 30-session average. */
export function volumeMultipleTier(multiple: number): Tier {
  if (multiple >= 3) return 3;
  if (multiple >= 1.75) return 2;
  if (multiple >= 1.15) return 1;
  return 0;
}

/** Return z-score against the prior window. Tier 2 is the 3-sigma line. */
export function sigmaTier(zScore: number | null): Tier {
  if (zScore === null) return 0;
  const magnitude = Math.abs(zScore);
  if (magnitude > 5) return 3;
  if (magnitude > SIGMA_OUTLIER) return 2;
  if (magnitude > 2) return 1;
  return 0;
}

const DOLLAR_RECORD_SHORT = 63; // ~3 months
const DOLLAR_RECORD_LONG = 252; // ~1 year

/** Rolling "is this the largest value in the trailing window" flags, O(n) via a monotonic deque. */
function trailingMaxFlags(values: number[], window: number): boolean[] {
  const flags = new Array<boolean>(values.length).fill(false);
  const candidates: number[] = []; // indices, values strictly decreasing
  for (let i = 0; i < values.length; i++) {
    // Strict `<`: an equal earlier value stays in the deque, so merely *tying* the
    // window does not count as a record. Popping on ties would flag every session
    // of a flat stretch, which is the exact "everything lights up" failure this
    // whole approach exists to avoid.
    while (candidates.length && values[candidates[candidates.length - 1]] < values[i]) {
      candidates.pop();
    }
    candidates.push(i);
    while (candidates[0] <= i - window) candidates.shift();
    // candidates[0] is the window's max; it being `i` means this session is it.
    // Only flag once a full window has elapsed — otherwise the opening rows are
    // trivially "records" against a window that barely exists.
    if (i >= window - 1 && values[i] > 0 && candidates[0] === i) {
      flags[i] = true;
    }
  }
  return flags;
}

/**
 * Flag dollar-volume records against trailing windows rather than the whole series.
 *
 * A percentile over all history is useless for a symbol that re-based an order of
 * magnitude: every session since the re-rating clears the all-time 95th percentile,
 * so the whole recent tape lights up and the colour stops meaning anything. Asking
 * "is this the biggest dollar day in three months / a year" stays rare by
 * construction, at any price level and in any era.
 */
export function dollarVolumeRecords(
  values: number[],
  shortWindow: number = DOLLAR_RECORD_SHORT,
  longWindow: number = DOLLAR_RECORD_LONG
): Tier[] {
  const short = trailingMaxFlags(values, shortWindow);
  const long = trailingMaxFlags(values, longWindow);
  return values.map((_, i) => (long[i] ? 2 : short[i] ? 1 : 0) as Tier);
}

/**
 * Whether the shorter volume average is running above or below the longer one.
 * Only expansion is worth colouring; a quiet tape is the default state.
 */
export function volumeTrend(shortAvg: number, longAvg: number): MoveTone {
  if (!(shortAvg > 0) || !(longAvg > 0)) return "flat";
  const ratio = shortAvg / longAvg;
  if (ratio >= 1.15) return "up";
  if (ratio <= 0.85) return "down";
  return "flat";
}
