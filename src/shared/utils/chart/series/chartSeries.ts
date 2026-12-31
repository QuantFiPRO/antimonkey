import type { TimeRange } from "../../../support/model/types";
import { tradingDateKey,tradingSegment } from "../../market/sessions/tradingSessions";
import { etDateKey } from "../../market/options/flow/optionsFlow";
import {
type ChartSnapshot,
type SelectedChartWindow,
RANGE_POLICY,
isMarketOpenAt,
MARKET_STALE_MS,
OFF_HOURS_STALE_MS,
type ChartResolution,
barsBySession,
CHART_RESOLUTIONS,
latestSessionWithAtLeast,
windowBounds,
resolutionsFrom,
filterWindowBars,
coversWeeklySessions,
tierCovers,
type ChartBar,
RETENTION_MS,
} from "./chartSeriesTiers";

export function selectChartWindow(
  snapshot: ChartSnapshot,
  range: TimeRange,
  now: number,
): SelectedChartWindow {
  const { preferred } = RANGE_POLICY[range];
  const stale = now - snapshot.generatedAt > (isMarketOpenAt(now) ? MARKET_STALE_MS : OFF_HOURS_STALE_MS);

  if (range === "1D") {
    const intradaySessions: Array<{ resolution: ChartResolution; sessions: ReturnType<typeof barsBySession> }> = [];
    for (const resolution of CHART_RESOLUTIONS) {
      if (resolution !== "1d") intradaySessions.push({ resolution, sessions: barsBySession(snapshot.tiers[resolution].filter(bar => bar.time <= now), resolution === "1m") });
    }
    let newestCompleteSession: string | null = null;
    for (const { sessions } of intradaySessions) {
      for (const [sessionKey, bars] of sessions) {
        if (
          bars.length >= 2 &&
          (newestCompleteSession === null || sessionKey > newestCompleteSession)
        ) {
          newestCompleteSession = sessionKey;
        }
      }
    }
    if (newestCompleteSession) {
      for (const { resolution, sessions } of intradaySessions) {
        const bars = sessions.get(newestCompleteSession) ?? [];
        if (bars.length >= 2) return { resolution, bars, stale };
      }
    }
    for (const resolution of CHART_RESOLUTIONS) {
      const bars = latestSessionWithAtLeast(snapshot.tiers[resolution], 1);
      if (bars.length > 0) return { resolution, bars, stale };
    }
    return { resolution: preferred, bars: [], stale };
  }

  const { start, end } = windowBounds(range, now);
  // Extended observations retain their full timestamps in 1D. Multi-day
  // market coordinates represent regular sessions, so do not collapse pre/post
  // observations onto each day's opening/closing coordinate in 1W.
  const weeklyMinutes = range === "1W" ? snapshot.tiers["1m"].filter(bar => tradingSegment(bar.time) === "regular").sort((a, b) => a.time - b.time) : null;
  for (const resolution of resolutionsFrom(preferred)) {
    const sorted = resolution === "1m" && weeklyMinutes ? weeklyMinutes : [...snapshot.tiers[resolution]].sort((a, b) => a.time - b.time);
    const windowBars = filterWindowBars(sorted, start, end);
    const covers = range === "1W" && resolution === "1m" && start != null
      ? coversWeeklySessions(windowBars, start, end) : tierCovers(sorted, windowBars, start, resolution);
    if (covers) {
      return { resolution, bars: windowBars, stale };
    }
    if (RANGE_POLICY[range].stitch && resolution !== "1d" && start != null && windowBars.length >= 2) {
      const seamKey = etDateKey(windowBars[0].time);
      const head = filterWindowBars([...snapshot.tiers["1d"]].sort((a, b) => a.time - b.time), start, end)
        .filter(bar => etDateKey(bar.time) < seamKey);
      if (head.length > 0) return { resolution, bars: [...head, ...windowBars], stale, seam: windowBars[0].time };
    }
  }

  const fallback = start == null ? [...CHART_RESOLUTIONS].reverse() : CHART_RESOLUTIONS;
  for (const resolution of fallback) {
    const sorted = resolution === "1m" && weeklyMinutes ? weeklyMinutes : [...snapshot.tiers[resolution]].sort((a, b) => a.time - b.time);
    const windowBars = filterWindowBars(sorted, start, end);
    if (windowBars.length >= 2) {
      return { resolution, bars: windowBars, stale };
    }
  }

  return { resolution: preferred, bars: [], stale };
}

export function pruneChartSnapshot(snapshot: ChartSnapshot, now: number): ChartSnapshot {
  const tiers = {} as Record<ChartResolution, ChartBar[]>;
  for (const resolution of CHART_RESOLUTIONS) {
    const retention = RETENTION_MS[resolution];
    tiers[resolution] =
      retention == null
        ? snapshot.tiers[resolution]
        : snapshot.tiers[resolution].filter((bar) => bar.time >= now - retention);
  }
  const represented = new Set(tiers["1m"].map(bar => tradingDateKey(bar.time)));
  return { ...snapshot, tiers, observedOneMinuteSessions: snapshot.observedOneMinuteSessions?.filter(key => represented.has(key)) };
}

export { CHART_SNAPSHOT_VERSION, type ChartResolution, CHART_RESOLUTIONS, type ChartBar, type ChartSnapshot, type SelectedChartWindow, sameEtSession, emptyChartSnapshot, validateChartSnapshot, mergeChartTier, mergeChartSnapshots } from "./chartSeriesTiers";
