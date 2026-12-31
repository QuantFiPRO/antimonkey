/**
 * Pure derivations for the public price-chart dashboard.
 *
 * The public chart reads a static build-time snapshot, so there is no live
 * quote and no wall clock: everything is derived from the snapshot's own bars,
 * and "now" is the snapshot's as-of instant.
 */
import {
  etDateKey,
} from "../../../shared/utils/market/options/flow/optionsFlow";
import type { ChartBar, ChartResolution, ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";

import { sessionVwap } from "@/shared/utils/chart/indicators/chartIndicators";

export { sessionVwap };
export { opexMarkersBetween } from "@/shared/utils/chart/indicators/opexMarkers";

const INTRADAY: readonly ChartResolution[] = ["1m", "5m", "15m", "1h"];

/**
 * The instant the snapshot describes: its newest bar (never later than when it
 * was generated). Used as the clock for window selection so the intraday
 * ranges are not empty just because the seed is a few days old.
 */
export function snapshotAsOf(snapshot: ChartSnapshot): number {
  let latest = -Infinity;
  for (const tier of Object.values(snapshot.tiers)) {
    const last = tier[tier.length - 1];
    if (last && last.time > latest) latest = last.time;
  }
  if (!Number.isFinite(latest)) return snapshot.generatedAt;
  return Math.min(latest, snapshot.generatedAt);
}

/** "Sep 18": the ET session date of the as-of instant. */
export function asOfLabel(asOf: number): string {
  const [year, month, day] = etDateKey(asOf).split("-").map(Number);
  const label = new Date(Date.UTC(year, month - 1, day, 12)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return label;
}

export interface SnapshotQuote {
  price: number;
  /** Change against the previous session's close, in percent. */
  changePercent: number | null;
  /** The latest session's volume, when the daily tier has it. */
  volume: number | null;
  open: number | null;
  previousClose: number | null;
  low: number | null;
  high: number | null;
  /** Typical-price VWAP calculated from the snapshot's intraday bars. */
  vwap: number | null;
}

/** The "quote" the snapshot implies for its latest session. */
export function snapshotQuote(snapshot: ChartSnapshot): SnapshotQuote | null {
  const daily = snapshot.tiers["1d"];
  const lastDaily = daily[daily.length - 1];
  let lastIntraday: ChartBar | undefined;
  for (const resolution of INTRADAY) {
    const tier = snapshot.tiers[resolution];
    const last = tier[tier.length - 1];
    if (last && (!lastIntraday || last.time > lastIntraday.time)) lastIntraday = last;
  }
  if (!lastDaily && !lastIntraday) return null;

  const dailyKey = lastDaily ? etDateKey(lastDaily.time) : "";
  const intradayKey = lastIntraday ? etDateKey(lastIntraday.time) : "";
  const sessionKey = dailyKey > intradayKey ? dailyKey : intradayKey;

  const dailyForSession = lastDaily && dailyKey === sessionKey ? lastDaily : undefined;
  const sessionBars = INTRADAY.map(resolution => snapshot.tiers[resolution].filter(bar => etDateKey(bar.time) === sessionKey))
    .find(bars => bars.length > 0) ?? [];
  const vwap = sessionVwap(sessionBars);
  const price = dailyForSession?.close ?? lastIntraday?.close;
  if (price === undefined) return null;

  let previousClose: number | undefined;
  for (let i = daily.length - 1; i >= 0; i--) {
    if (etDateKey(daily[i].time) < sessionKey) {
      previousClose = daily[i].close;
      break;
    }
  }
  return {
    price,
    changePercent: previousClose && previousClose > 0 ? ((price - previousClose) / previousClose) * 100 : null,
    volume: dailyForSession && dailyForSession.volume > 0 ? dailyForSession.volume : null,
    open: dailyForSession?.open ?? sessionBars[0]?.open ?? null,
    previousClose: previousClose ?? null,
    low: dailyForSession?.low ?? (sessionBars.length ? Math.min(...sessionBars.map(bar => bar.low)) : null),
    high: dailyForSession?.high ?? (sessionBars.length ? Math.max(...sessionBars.map(bar => bar.high)) : null),
    vwap: vwap[vwap.length - 1]?.y ?? null,
  };
}

/**
 * Average daily volume over the last `days` sessions, or null without that
 * much history. The snapshot is complete sessions only, so nothing is held out.
 */
export function averageDailyVolume(snapshot: ChartSnapshot, days: number): number | null {
  const volumes: number[] = [];
  for (const bar of snapshot.tiers["1d"]) {
    if (bar.volume > 0) volumes.push(bar.volume);
  }
  if (volumes.length < days) return null;
  return Math.round(volumes.slice(-days).reduce((sum, volume) => sum + volume, 0) / days);
}
