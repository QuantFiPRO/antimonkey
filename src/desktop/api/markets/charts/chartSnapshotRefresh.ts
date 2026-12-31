import {
type ChartSnapshot,
type ChartBar,
type ChartResolution,
CHART_RESOLUTIONS,
emptyChartSnapshot,
mergeChartSnapshots,
pruneChartSnapshot,
} from "../../../../shared/utils/chart/series/chartSeries";
import { fetchYahooIntraday,fetchYahooChartTier,type YahooIntradayPoint,type YahooOHLCVPoint } from "../market/yahoo/yahoo";
import { fetchYahooDailyTier } from "../market/yahoo/yahooDaily";
import { tradingDateKey,type TradingSegment } from "../../../../shared/utils/market/sessions/tradingSessions";

export interface ChartRefreshFetchers {
  intraday1m: (symbol: string) => Promise<YahooIntradayPoint[]>;
  bars5m: (symbol: string) => Promise<YahooOHLCVPoint[]>;
  bars15m: (symbol: string) => Promise<YahooOHLCVPoint[]>;
  bars1h: (symbol: string) => Promise<YahooOHLCVPoint[]>;
  /** Daily bars newer than `lastBarTime`; the bundled seed holds the history. */
  daily: (symbol: string, lastBarTime?: number) => Promise<YahooOHLCVPoint[]>;
}

export interface ChartRefreshResult {
  snapshot: ChartSnapshot;
  errors: Partial<Record<ChartResolution, Error>>;
  refreshed: ChartResolution[];
}

export const defaultChartRefreshFetchers: ChartRefreshFetchers = {
  intraday1m: (symbol) => fetchYahooIntraday(symbol),
  bars5m: (symbol) => fetchYahooChartTier(symbol, "5m", "1mo"),
  bars15m: (symbol) => fetchYahooChartTier(symbol, "15m", "1mo"),
  bars1h: (symbol) => fetchYahooChartTier(symbol, "1h", "2y"),
  daily: (symbol, lastBarTime) => fetchYahooDailyTier(symbol, lastBarTime),
};

function normalizeYahooIntraday(points: YahooIntradayPoint[]): ChartBar[] {
  const bars: ChartBar[] = [];
  for (const point of points) {
    const time = new Date(point.time).getTime();
    if (!Number.isFinite(time)) continue;
    bars.push({ time, open: point.open ?? point.price, high: point.high ?? point.price,
      low: point.low ?? point.price, close: point.price, volume: point.volume });
  }
  return bars;
}

function normalizeYahooOHLCV(points: YahooOHLCVPoint[]): ChartBar[] {
  const bars: ChartBar[] = [];
  for (const point of points) {
    const time = new Date(point.time).getTime();
    if (!Number.isFinite(time)) continue;
    bars.push({ time, open: point.open, high: point.high, low: point.low,
      close: point.close, volume: point.volume });
  }
  return bars;
}

const POLL_CADENCE_MS: Record<ChartResolution, number> = {
  "1m": 0,
  "5m": 5 * 60_000,
  "15m": 5 * 60_000,
  "1h": 60 * 60_000,
  "1d": 60 * 60_000,
};

export function chartRefreshResolutionsDue(
  lastAttemptAt: Partial<Record<ChartResolution, number>>,
  now: number,
): ChartResolution[] {
  return CHART_RESOLUTIONS.filter((resolution) => {
    const lastAttempt = lastAttemptAt[resolution];
    return lastAttempt === undefined
      || !Number.isFinite(lastAttempt)
      || now - lastAttempt >= POLL_CADENCE_MS[resolution];
  });
}
/** Extended hours need the observed 1m tape. Capture the completed regular tiers once at close. */
export function chartPollingResolutions(due: ChartResolution[], phase: TradingSegment, previous: TradingSegment | null): ChartResolution[] {
  if (previous === "regular" && phase === "afterhours") return [...CHART_RESOLUTIONS];
  return phase === "regular" ? due : due.filter(resolution => resolution === "1m" || resolution === "1d");
}

export interface ChartRefreshCoordinator {
  request(resolutions: readonly ChartResolution[]): Promise<void>;
  cancel(): void;
  resume(): void;
}

export function createChartRefreshCoordinator(
  runBatch: (
    resolutions: readonly ChartResolution[],
    isCancelled: () => boolean,
  ) => Promise<void>,
): ChartRefreshCoordinator {
  let active: Set<ChartResolution> | null = null;
  const pending = new Set<ChartResolution>();
  let drainPromise: Promise<void> | null = null;
  let cancelled = false;
  let generation = 0;

  const ordered = (resolutions: Iterable<ChartResolution>) => {
    const selected = new Set(resolutions);
    return CHART_RESOLUTIONS.filter((resolution) => selected.has(resolution));
  };

  const drain = async (): Promise<void> => {
    try {
      while (!cancelled && pending.size > 0) {
        const batch = ordered(pending);
        pending.clear();
        active = new Set(batch);
        const batchGeneration = generation;
        try {
          await runBatch(
            batch,
            () => cancelled || generation !== batchGeneration,
          );
        } finally {
          active = null;
        }
      }
    } finally {
      active = null;
      drainPromise = null;
      if (!cancelled && pending.size > 0) {
        drainPromise = drain();
      }
    }
  };

  return {
    request(resolutions) {
      if (cancelled) return Promise.resolve();
      const requested = ordered(resolutions);
      const missing = active
        ? requested.filter((resolution) => !active!.has(resolution))
        : requested;
      const toQueue = active && missing.length > 0 ? missing : requested;
      for (const resolution of toQueue) pending.add(resolution);
      if (!drainPromise && pending.size > 0) drainPromise = drain();
      return drainPromise ?? Promise.resolve();
    },
    cancel() {
      cancelled = true;
      generation += 1;
      pending.clear();
    },
    resume() {
      cancelled = false;
    },
  };
}

export function acceptChartRefreshSnapshot(
  current: ChartSnapshot,
  refreshed: ChartSnapshot,
  now: number,
): ChartSnapshot {
  return pruneChartSnapshot(mergeChartSnapshots(current, refreshed), now);
}

export async function refreshChartSnapshot(
  base: ChartSnapshot,
  symbol: string,
  fetchers: ChartRefreshFetchers,
  now: number,
  resolutions: readonly ChartResolution[] = CHART_RESOLUTIONS,
): Promise<ChartRefreshResult> {
  if (base.symbol !== symbol) {
    throw new Error(`Symbol mismatch: base=${base.symbol}, requested=${symbol}`);
  }

  const selected = CHART_RESOLUTIONS.filter((resolution) => resolutions.includes(resolution));
  const fetchTier: Record<ChartResolution, () => Promise<ChartBar[]>> = {
    "1m": async () => normalizeYahooIntraday(await fetchers.intraday1m(symbol)),
    "5m": async () => normalizeYahooOHLCV(await fetchers.bars5m(symbol)),
    "15m": async () => normalizeYahooOHLCV(await fetchers.bars15m(symbol)),
    "1h": async () => normalizeYahooOHLCV(await fetchers.bars1h(symbol)),
    "1d": async () => normalizeYahooOHLCV(await fetchers.daily(symbol, base.tiers["1d"].at(-1)?.time)),
  };
  const settled = await Promise.allSettled(selected.map(async (resolution) => ({
    resolution,
    bars: await fetchTier[resolution](),
  })));

  const errors: Partial<Record<ChartResolution, Error>> = {};
  let hasSuccessfulFetch = false;
  const refreshed: ChartResolution[] = [];
  const incoming = emptyChartSnapshot(symbol, now);

  settled.forEach((result, index) => {
    const resolution = selected[index];
    if (result.status === "rejected") {
      errors[resolution] = result.reason instanceof Error
        ? result.reason
        : new Error(String(result.reason));
      return;
    }
    if (result.value.bars.length === 0) return;
    incoming.tiers[resolution] = result.value.bars;
    refreshed.push(resolution);
    if (resolution === "1m") incoming.observedOneMinuteSessions = [...new Set(result.value.bars.map(bar => tradingDateKey(bar.time)))];
    hasSuccessfulFetch = true;
  });

  let updated = hasSuccessfulFetch
    ? mergeChartSnapshots(base, incoming)
    : { ...base, generatedAt: base.generatedAt };
  if (!hasSuccessfulFetch) {
    updated.generatedAt = base.generatedAt;
  }
  updated = pruneChartSnapshot(updated, now);

  return {
    snapshot: updated,
    errors,
    refreshed,
  };
}
