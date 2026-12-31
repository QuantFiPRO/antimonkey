import { type DailyReturnRow,type HistoryWindow,DATE_ONLY,type MoveMode,type RankedRow } from "./series/historicalSeries";

/**
 * Three significant figures: 1.23, 12.3, 123. Returns the four-digit form when
 * the value rounds up to 1000, so a caller can carry it into the next unit.
 */
function threeSignificant(value: number): string {
  for (const digits of [2, 1, 0]) {
    const text = value.toFixed(digits);
    if (Math.abs(Number(text)) < 10 ** (3 - digits)) return text;
  }
  return value.toFixed(0);
}

const COMPACT_UNITS: Array<[number, string]> = [
  [1e3, "K"],
  [1e6, "M"],
  [1e9, "B"],
];

/**
 * `950`, `1.23K`, `12.3K`, `123K`, `1.23M` — the table's one volume format.
 *
 * Three significant figures is what a scan down a column can use, and it keeps
 * every volume cell the same width whatever the era, which is what lets the
 * table fit the window instead of scrolling sideways.
 */
export function formatCompactVolume(value: number): string {
  const abs = Math.abs(value);
  if (Math.round(abs) < 1_000) return String(Math.round(abs));
  for (let i = 0; i < COMPACT_UNITS.length; i++) {
    const [size, suffix] = COMPACT_UNITS[i];
    const text = threeSignificant(abs / size);
    // 999,950 is "1.00M", never "1000K".
    if (Number(text) < 1_000 || i === COMPACT_UNITS.length - 1) return `${text}${suffix}`;
  }
  return String(Math.round(abs));
}

/** Dollars in the same shape: `$366K`, and `-$70.2K` / `+$60.1K` when signed. */
export function formatCompactUsd(value: number, signed = false): string {
  if (Math.round(Math.abs(value)) === 0) return "$0";
  const body = `$${formatCompactVolume(value)}`;
  if (value < 0) return `-${body}`;
  return signed ? `+${body}` : body;
}

/** A volume multiple: `2.35×`, `12.3×`, `123×`. */
export function formatMultiple(value: number): string {
  return `${threeSignificant(value)}×`;
}

function shiftYears(date: string, years: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(y - years, m - 1, d));
  return shifted.toISOString().slice(0, 10);
}

/** Trim to a trailing window measured back from `asOf` (inclusive). */
export function filterByWindow(
  rows: DailyReturnRow[],
  window: HistoryWindow,
  asOf: string
): DailyReturnRow[] {
  if (window === "ALL" || !DATE_ONLY.test(asOf)) return rows;
  const years = window === "1Y" ? 1 : window === "5Y" ? 5 : 10;
  const cutoff = shiftYears(asOf, years);
  return rows.filter((r) => r.date >= cutoff);
}

/**
 * Order and rank rows for a view. `declines` ranks most-negative first, `gains`
 * most-positive first, `all` by absolute magnitude. Suspected splits are ranked
 * last with rank 0 so they stay visible without polluting the leaderboard.
 */
/**
 * Collapse floating-point noise before comparing moves.
 *
 * (72.9 - 81) / 81 is -10.000000000000012, not -10, so two economically identical
 * sessions would otherwise sort apart and receive different ranks. Nine decimals is
 * far below any meaningful precision on a percentage.
 */
const RANK_EPSILON = 1e-9;
const quantize = (value: number) => Math.round(value / RANK_EPSILON) * RANK_EPSILON;

export function rankRows(rows: DailyReturnRow[], mode: MoveMode): RankedRow[] {
  const clean = rows.filter((r) => !r.suspectSplit);
  const suspects = rows.filter((r) => r.suspectSplit);

  const eligible =
    mode === "declines"
      ? clean.filter((r) => r.pctChange < 0)
      : mode === "gains"
        ? clean.filter((r) => r.pctChange > 0)
        : clean;

  const sortKey = (row: DailyReturnRow) =>
    quantize(mode === "all" ? Math.abs(row.pctChange) : row.pctChange);

  const sorted = [...eligible].sort((a, b) => {
    const ka = sortKey(a);
    const kb = sortKey(b);
    const diff = mode === "declines" ? ka - kb : kb - ka;
    // Deterministic tie-break: newer session first.
    if (diff !== 0) return diff;
    return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
  });

  const ranked: RankedRow[] = [];
  let lastPct: number | null = null;
  let lastRank = 0;
  sorted.forEach((row, index) => {
    const key = sortKey(row);
    // Dense-ish ranking: identical moves share a rank, the next distinct value
    // resumes at its ordinal position.
    if (lastPct === null || key !== lastPct) {
      lastRank = index + 1;
      lastPct = key;
    }
    ranked.push({ ...row, rank: lastRank });
  });

  return ranked.concat(suspects.map((r) => ({ ...r, rank: 0 })));
}

export interface DaySummary {
  date: string;
  pctChange: number;
  close: number;
  prevClose: number;
}

export interface HistoricalSummary {
  worstDay: DaySummary | null;
  bestDay: DaySummary | null;
  current: DaySummary | null;
  /** Rank of the current day among all same-direction sessions, all history. */
  currentRank: number | null;
  /** Size of the pool `currentRank` is drawn from. */
  currentRankPool: number;
  currentDirection: MoveMode | null;
  totalSessions: number;
}

/**
 * All-history reference points for the summary strip. Deliberately independent of
 * the active window/mode filters — "worst day ever" must not move when the view does.
 */
export function summarize(rows: DailyReturnRow[], latestDate: string): HistoricalSummary {
  const clean = rows.filter((r) => !r.suspectSplit);
  const toSummary = (r: DailyReturnRow): DaySummary => ({
    date: r.date,
    pctChange: r.pctChange,
    close: r.close,
    prevClose: r.prevClose,
  });

  let worst: DailyReturnRow | null = null;
  let best: DailyReturnRow | null = null;
  for (const row of clean) {
    if (!worst || row.pctChange < worst.pctChange) worst = row;
    if (!best || row.pctChange > best.pctChange) best = row;
  }

  const currentRow = clean.find((r) => r.date === latestDate) ?? null;
  let currentRank: number | null = null;
  let currentRankPool = 0;
  let currentDirection: MoveMode | null = null;

  if (currentRow && currentRow.pctChange !== 0) {
    currentDirection = currentRow.pctChange < 0 ? "declines" : "gains";
    const ranked = rankRows(clean, currentDirection);
    const match = ranked.find((r) => r.date === currentRow.date && r.rank > 0);
    currentRank = match ? match.rank : null;
    currentRankPool = ranked.filter((r) => r.rank > 0).length;
  }

  return {
    worstDay: worst ? toSummary(worst) : null,
    bestDay: best ? toSummary(best) : null,
    current: currentRow ? toSummary(currentRow) : null,
    currentRank,
    currentRankPool,
    currentDirection,
    totalSessions: clean.length,
  };
}
