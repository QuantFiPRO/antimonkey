import type { DailyPrice } from "../../../shared/support/model/types";
import { etDateKey, etSessionSpan } from "../../../shared/utils/market/options/flow/optionsFlow";
import type { ChartBar, ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";

const DAY_MS = 86_400_000;
/** The window the IR cadence read from InfluxDB before it moved to local bars. */
export const DAILY_PRICE_WINDOW_DAYS = 1200;

/**
 * Daily closes and their session-over-session change, from the chart's own
 * daily tier (bundled seed + cache + Yahoo refresh). Same values the private
 * InfluxDB series held, with no network or credential.
 */
export function dailyPricesFromBars(bars: readonly ChartBar[], now: number, windowDays = DAILY_PRICE_WINDOW_DAYS): DailyPrice[] {
  const start = now - windowDays * DAY_MS;
  const prices: DailyPrice[] = [];
  for (const bar of bars) {
    if (bar.time < start || bar.time > now || !(bar.close > 0)) continue;
    const date = etDateKey(bar.time);
    // One row per session: a later bar for the same date replaces the earlier.
    if (prices.at(-1)?.date === date) prices.pop();
    const previous = prices.at(-1);
    prices.push({ date, close: bar.close, pctChange: previous ? (bar.close - previous.close) / previous.close * 100 : 0 });
  }
  return prices;
}

/** The newest moment the local data actually describes: the last minute bar,
 * or the close of the last daily session once that close has passed. */
export function lastObservedAt(snapshot: ChartSnapshot, now: number): number | null {
  let latest: number | null = null;
  const minute = snapshot.tiers["1m"].at(-1);
  if (minute && minute.time <= now) latest = minute.time + 60_000;
  const daily = snapshot.tiers["1d"].at(-1);
  if (daily && daily.time <= now) {
    const { close } = etSessionSpan(etDateKey(daily.time));
    const observed = Math.min(close, now);
    if (latest === null || observed > latest) latest = observed;
  }
  return latest === null ? null : Math.min(latest, now);
}

const AS_OF = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

/** Sidebar footer when no live quote can be reached: never a live-looking price.
 * Short enough for the footer; times are Eastern like the chart axis. */
export function offlineQuoteLabel(snapshot: ChartSnapshot, now: number): string {
  const observed = lastObservedAt(snapshot, now);
  return observed === null ? "Offline · no data yet" : `Offline · ${AS_OF.format(observed)}`;
}
