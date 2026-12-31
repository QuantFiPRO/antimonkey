import type { TimeRange } from "../../../support/model/types";
import { etDateKey,etSessionSpan } from "../../market/options/flow/optionsFlow";
import { activeTradingSegment,isTradingDate,sessionSchedule,shiftSessionKey,tradingDateKey } from "../../market/sessions/tradingSessions";

export const CHART_SNAPSHOT_VERSION = 1 as const;
export type ChartResolution = "1m" | "5m" | "15m" | "1h" | "1d";
export const CHART_RESOLUTIONS: readonly ChartResolution[] = ["1m", "5m", "15m", "1h", "1d"];

export interface ChartBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartSnapshot {
  version: typeof CHART_SNAPSHOT_VERSION;
  symbol: string;
  generatedAt: number;
  tiers: Record<ChartResolution, ChartBar[]>;
  /** Sessions refreshed from sparse source observations; old forward-filled 1m caches are replaced. */
  observedOneMinuteSessions?: string[];
}

export interface SelectedChartWindow {
  resolution: ChartResolution;
  bars: ChartBar[];
  stale: boolean;
  seam?: number; // stitched windows: daily bars before, `resolution` bars from here
}

const DAY_MS = 86_400_000;

/** `stitch`: Yahoo keeps ~730 days of 1h bars; 2Y/3Y lead with daily sessions until hourly begins. */
export const RANGE_POLICY: Record<TimeRange, { preferred: ChartResolution; days: number | null; stitch?: boolean }> = {
  "1D": { preferred: "1m", days: 1 },
  "1W": { preferred: "1m", days: 7 },
  "1M": { preferred: "15m", days: 31 },
  "3M": { preferred: "1h", days: 93 },
  "6M": { preferred: "1h", days: 186 },
  "9M": { preferred: "1h", days: 279 },
  "1Y": { preferred: "1h", days: 366 },
  "2Y": { preferred: "1h", days: 732, stitch: true },
  "3Y": { preferred: "1h", days: 1098, stitch: true },
  "5Y": { preferred: "1d", days: 1830 },
  "10Y": { preferred: "1d", days: 3660 },
  // Daily history runs back to 2000 (Influx on desktop, the Yahoo period1/period2 seed on web),
  // so 15Y is a client-side trim of the same 1d tier; Yahoo has no 15y range.
  "15Y": { preferred: "1d", days: 5490 },
  "MAX": { preferred: "1d", days: null },
};

const RESOLUTION_MS: Record<ChartResolution, number> = {
  "1m": 60_000,
  "5m": 5 * 60_000,
  "15m": 15 * 60_000,
  "1h": 60 * 60_000,
  "1d": DAY_MS,
};

export const RETENTION_MS: Record<ChartResolution, number | null> = {
  "1m": 7 * DAY_MS,
  "5m": 60 * DAY_MS,
  "15m": 60 * DAY_MS,
  "1h": 1100 * DAY_MS, // past Yahoo's 730-day limit so cached hourly history grows toward 3Y
  "1d": null,
};

export const MARKET_STALE_MS = 5 * 60_000, OFF_HOURS_STALE_MS = 6 * 60 * 60_000;

export function isMarketOpenAt(now: number): boolean {
  return activeTradingSegment(now) !== null;
}

function isValidChartBar(value: unknown): value is ChartBar {
  if (!value || typeof value !== "object") return false;
  const bar = value as Record<string, unknown>;
  return (
    typeof bar.time === "number" &&
    Number.isFinite(bar.time) &&
    typeof bar.open === "number" &&
    Number.isFinite(bar.open) &&
    typeof bar.high === "number" &&
    Number.isFinite(bar.high) &&
    typeof bar.low === "number" &&
    Number.isFinite(bar.low) &&
    typeof bar.close === "number" &&
    Number.isFinite(bar.close) &&
    typeof bar.volume === "number" &&
    Number.isFinite(bar.volume)
  );
}

export function barsBySession(bars: ChartBar[], extended = false): Map<string, ChartBar[]> {
  const bySession = new Map<string, ChartBar[]>();
  for (const bar of [...bars].sort((a, b) => a.time - b.time)) {
    const key = extended ? tradingDateKey(bar.time) : etDateKey(bar.time);
    const session = bySession.get(key);
    if (session) session.push(bar);
    else bySession.set(key, [bar]);
  }
  return bySession;
}

export function latestSessionWithAtLeast(bars: ChartBar[], minimumPoints: number): ChartBar[] {
  return [...barsBySession(bars).entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .find(([, session]) => session.length >= minimumPoints)?.[1] ?? [];
}

export function windowBounds(range: TimeRange, now: number): { start: number | null; end: number } {
  const { days } = RANGE_POLICY[range];
  if (days == null) return { start: null, end: now };
  return { start: now - days * DAY_MS, end: now };
}

export function filterWindowBars(bars: ChartBar[], start: number | null, end: number): ChartBar[] {
  return start == null
    ? bars.filter((bar) => bar.time <= end)
    : bars.filter((bar) => bar.time >= start && bar.time <= end);
}

export function tierCovers(
  storedBars: ChartBar[],
  visibleBars: ChartBar[],
  start: number | null,
  resolution: ChartResolution,
): boolean {
  if (visibleBars.length < 2 || storedBars.length === 0) return false;
  if (start == null) return true;
  const interval = RESOLUTION_MS[resolution];
  return storedBars[0].time <= start + interval;
}

export function resolutionsFrom(preferred: ChartResolution): ChartResolution[] {
  const index = CHART_RESOLUTIONS.indexOf(preferred);
  return CHART_RESOLUTIONS.slice(index);
}

/** A weekend or sparse pre/post tape is not missing regular coverage. Require
 * every intersecting market session so a latest-day cache cannot truncate 1W. */
export function coversWeeklySessions(bars: readonly ChartBar[], start: number, end: number): boolean {
  const counts = new Map<string, number>();
  for (const bar of bars) {
    const key = etDateKey(bar.time);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (let key = etDateKey(start), last = etDateKey(end); key <= last; key = shiftSessionKey(key, 1)) {
    if (!isTradingDate(key)) continue;
    const { open, close } = sessionSchedule(key);
    if (close <= start || open >= end) continue;
    if ((counts.get(key) ?? 0) < 2) return false;
  }
  return bars.length >= 2;
}

export function sameEtSession(left: number, right: number): boolean {
  return etDateKey(left) === etDateKey(right);
}

export function emptyChartSnapshot(symbol: string, generatedAt: number): ChartSnapshot {
  return {
    version: CHART_SNAPSHOT_VERSION,
    symbol,
    generatedAt,
    tiers: {
      "1m": [],
      "5m": [],
      "15m": [],
      "1h": [],
      "1d": [],
    },
  };
}

export function validateChartSnapshot(value: unknown): ChartSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== CHART_SNAPSHOT_VERSION) return null;
  if (typeof candidate.symbol !== "string" || candidate.symbol.length === 0) return null;
  if (typeof candidate.generatedAt !== "number" || !Number.isFinite(candidate.generatedAt)) return null;
  if (!candidate.tiers || typeof candidate.tiers !== "object") return null;

  const tiers = candidate.tiers as Record<string, unknown>;
  const normalized: Record<ChartResolution, ChartBar[]> = {
    "1m": [],
    "5m": [],
    "15m": [],
    "1h": [],
    "1d": [],
  };

  for (const resolution of CHART_RESOLUTIONS) {
    const tier = tiers[resolution];
    if (!Array.isArray(tier)) return null;
    for (const bar of tier) {
      if (!isValidChartBar(bar)) return null;
    }
    normalized[resolution] = tier as ChartBar[];
  }

  return {
    version: CHART_SNAPSHOT_VERSION,
    symbol: candidate.symbol,
    generatedAt: candidate.generatedAt,
    tiers: normalized,
    observedOneMinuteSessions: Array.isArray(candidate.observedOneMinuteSessions)
      ? candidate.observedOneMinuteSessions.filter((key): key is string => typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key)) : undefined,
  };
}

export function mergeChartTier(existing: ChartBar[], incoming: ChartBar[]): ChartBar[] {
  const byTime = new Map<number, ChartBar>();
  for (const bar of existing) byTime.set(bar.time, bar);
  for (const bar of incoming) byTime.set(bar.time, bar);
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

const CANONICAL_DAILY_TIERS = new WeakMap<ChartBar[], ChartBar[]>();
/** Bar time → its session's open. The seed, cache and refresh share most stamps. */
const SESSION_OPEN_AT = new Map<number, number>();

function sessionOpenAt(time: number): number {
  let open = SESSION_OPEN_AT.get(time);
  if (open === undefined) {
    open = etSessionSpan(etDateKey(time)).open;
    SESSION_OPEN_AT.set(time, open);
  }
  return open;
}

function canonicalizeDailyTier(bars: ChartBar[]): ChartBar[] {
  const cached = CANONICAL_DAILY_TIERS.get(bars);
  if (cached) return cached;
  const canonical = mergeChartTier([], bars.map((bar) => ({
    ...bar,
    time: sessionOpenAt(bar.time),
  })));
  CANONICAL_DAILY_TIERS.set(bars, canonical);
  CANONICAL_DAILY_TIERS.set(canonical, canonical);
  return canonical;
}

export function mergeChartSnapshots(base: ChartSnapshot, incoming: ChartSnapshot): ChartSnapshot {
  const [older, newer] =
    base.generatedAt <= incoming.generatedAt
      ? [base, incoming]
      : [incoming, base];
  const tiers = {} as Record<ChartResolution, ChartBar[]>;
  for (const resolution of CHART_RESOLUTIONS) {
    const olderBars = resolution === "1d"
      ? canonicalizeDailyTier(older.tiers[resolution])
      : older.tiers[resolution];
    const newerBars = resolution === "1d"
      ? canonicalizeDailyTier(newer.tiers[resolution])
      : newer.tiers[resolution];
    const observedSessions = newer.observedOneMinuteSessions;
    const replaced = resolution === "1m" && observedSessions?.length
      ? olderBars.filter(bar => !observedSessions.includes(tradingDateKey(bar.time))) : olderBars;
    tiers[resolution] = olderBars === newerBars || newerBars.length === 0
      ? olderBars
      : replaced.length === 0
        ? newerBars
        : mergeChartTier(replaced, newerBars);
    if (resolution === "1d") {
      CANONICAL_DAILY_TIERS.set(tiers[resolution], tiers[resolution]);
    }
  }
  return {
    version: CHART_SNAPSHOT_VERSION,
    symbol: newer.symbol || older.symbol,
    generatedAt: newer.generatedAt,
    tiers,
    observedOneMinuteSessions: [...new Set([...(older.observedOneMinuteSessions ?? []), ...(newer.observedOneMinuteSessions ?? [])])],
  };
}
