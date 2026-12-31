import { etDateKey } from "../../../../market/options/flow/optionsFlow";
import { expectedLatestSession } from "../../../../market/historical/historical";
import type { ChartResolution, SelectedChartWindow } from "../../../series/chartSeries";
import { activeTradingSegment, sessionSchedule, tradingDateKey, tradingSegment, isTradingDate } from "../../../../market/sessions/tradingSessions";

/** A live cache this close to now joins the quote without a visible gap. */
const LIVE_CACHE_FRESH_MS = 5 * 60_000;

const BAR_MS: Record<ChartResolution, number> = {
  "1m": 60_000,
  "5m": 5 * 60_000,
  "15m": 15 * 60_000,
  "1h": 60 * 60_000,
  "1d": 86_400_000,
};

function liveSessionAt(now: number): boolean {
  return activeTradingSegment(now) === "regular";
}

/** The latest session that should have printed by now, skipping weekends and known holidays. */
function latestExpectedSession(now: number): string {
  let key = expectedLatestSession(new Date(now));
  while (!isTradingDate(key)) {
    const cursor = new Date(Date.parse(`${key}T12:00:00Z`) - 86_400_000);
    while (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6) cursor.setUTCDate(cursor.getUTCDate() - 1);
    key = cursor.toISOString().slice(0, 10);
  }
  return key;
}

/**
 * Presentation gate for the 1D chart.
 *
 * Before this launch's 1-minute refresh lands, cached bars paint only when they
 * are provably current: a live session whose last bar is minutes old, or the
 * latest expected session complete through the close. Anything older waits for
 * that one refresh rather than presenting a stale session as today's.
 */
export function oneDayChartReady(window: SelectedChartWindow, now: number, refreshed: boolean): boolean {
  if (window.bars.length < 2) return false;
  const latest = window.bars[window.bars.length - 1].time;
  if (latest > now + 60_000) return false;
  const active = activeTradingSegment(now, window.bars.some(bar => tradingSegment(bar.time) === "overnight"));
  if (active === "premarket" || active === "overnight") {
    return tradingDateKey(latest) === tradingDateKey(now) && (refreshed || now - latest <= LIVE_CACHE_FRESH_MS);
  }
  if (liveSessionAt(now)) {
    if (etDateKey(latest) !== etDateKey(now)) return false;
    return refreshed || now - latest <= LIVE_CACHE_FRESH_MS;
  }
  const latestKey = etDateKey(latest);
  if (!refreshed) {
    return latestKey === latestExpectedSession(now)
      && latest + BAR_MS[window.resolution] >= sessionSchedule(latestKey).close - 60_000;
  }
  // Off hours may show the last completed session. A single missing weekday
  // can be an exchange holiday; more than that is too old to present as latest.
  const expected = expectedLatestSession(new Date(now));
  if (latestKey > expected) return false;
  let missingWeekdays = 0;
  for (let cursor = Date.parse(`${latestKey}T12:00:00Z`) + 86_400_000;
    cursor <= Date.parse(`${expected}T12:00:00Z`);
    cursor += 86_400_000) {
    const day = new Date(cursor).getUTCDay();
    if (day !== 0 && day !== 6) missingWeekdays++;
  }
  return missingWeekdays <= 1;
}
