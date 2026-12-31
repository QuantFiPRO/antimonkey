// IR cadence is a presentation-only read of the locally stored @NYSE_UAMY
// history and the UAMY close series already used elsewhere in the app. Keeping
// it pure makes the calendar-day rules explicit and prevents the chart from
// ever needing to fetch, interpolate, or manually enter social data.
import type { TwitterPost } from "../../../../../desktop/api/twitter/twitter";
import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import { localDateKey } from "../../../features/twitter/calendar/twitterDate";
import { dateKeyOf, keysBetween, shiftKey } from "../../../features/twitter/analytics/twitterAnalytics";

export type IRCadenceState = "QUIET" | "WATCH" | "HOT" | "SATURATION";

export interface IRCadencePoint {
  dateKey: string;
  /** Total original @NYSE_UAMY posts in the inclusive trailing seven calendar days. */
  posts7: number;
  activeDays7: number;
  /** Longest consecutive run of active calendar days inside that seven-day window. */
  maxStreak7: number;
  /** Consecutive active calendar days ending on this date. */
  dayStreak: number;
  close: number | null;
  dma20: number | null;
  /** Null when there is no market close or not yet a full 20-session average. */
  above20Dma: boolean | null;
  state: IRCadenceState;
  /** The third day of a consecutive posting run (marked once per run). */
  threeDayStreak: boolean;
  /** The day the HOT state begins. */
  hotStart: boolean;
  /** The day the SATURATION state begins. */
  saturationStart: boolean;
}

/** Noon-local date construction avoids DST edges for calendar-only chart points. */
export function irCadenceTimestamp(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12).getTime();
}

function postCountsByDay(posts: Pick<TwitterPost, "created_at">[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const post of posts) {
    const dateKey = localDateKey(post.created_at);
    if (dateKey) counts.set(dateKey, (counts.get(dateKey) ?? 0) + 1);
  }
  return counts;
}

function dma20ByDay(prices: DailyPrice[]): Map<string, number> {
  const closesByDay = new Map<string, number>();
  for (const price of prices) {
    if (price.date && Number.isFinite(price.close) && price.close > 0) closesByDay.set(price.date, price.close);
  }

  const closes: number[] = [];
  const averages = new Map<string, number>();
  for (const dateKey of [...closesByDay.keys()].sort()) {
    closes.push(closesByDay.get(dateKey)!);
    if (closes.length > 20) closes.shift();
    if (closes.length === 20) averages.set(dateKey, closes.reduce((sum, close) => sum + close, 0) / 20);
  }
  return averages;
}

/**
 * Backfill a daily IR regime through `endKey` from the complete supplied local
 * post history. Posts are deliberately counted by the same local publish day
 * as the Twitter calendar. Weekend/non-session rows remain on the timeline,
 * but cannot produce a price-gated regime signal without a close and 20DMA.
 */
export function buildIRCadenceSeries(
  posts: Pick<TwitterPost, "created_at">[],
  prices: DailyPrice[],
  endKey = dateKeyOf(new Date()),
): IRCadencePoint[] {
  const counts = postCountsByDay(posts);
  const firstKey = [...counts.keys()].sort()[0];
  if (!firstKey || firstKey > endKey) return [];

  const closesByDay = new Map<string, number>();
  for (const price of prices) {
    if (price.date && Number.isFinite(price.close) && price.close > 0) closesByDay.set(price.date, price.close);
  }
  const dmaByDay = dma20ByDay(prices);

  const points: IRCadencePoint[] = [];
  let priorState: IRCadenceState = "QUIET";
  let dayStreak = 0;
  for (const dateKey of keysBetween(firstKey, endKey)) {
    const postsToday = counts.get(dateKey) ?? 0;
    dayStreak = postsToday > 0 ? dayStreak + 1 : 0;

    let posts7 = 0;
    let activeDays7 = 0;
    let maxStreak7 = 0;
    let windowStreak = 0;
    for (const windowKey of keysBetween(shiftKey(dateKey, -6), dateKey)) {
      const count = counts.get(windowKey) ?? 0;
      posts7 += count;
      if (count > 0) {
        activeDays7++;
        windowStreak++;
        maxStreak7 = Math.max(maxStreak7, windowStreak);
      } else {
        windowStreak = 0;
      }
    }

    const close = closesByDay.get(dateKey) ?? null;
    const dma20 = dmaByDay.get(dateKey) ?? null;
    const above20Dma = close !== null && dma20 !== null ? close > dma20 : null;
    const state: IRCadenceState = above20Dma
      ? posts7 >= 7 && activeDays7 >= 3
        ? "SATURATION"
        : posts7 >= 5 && activeDays7 >= 3
          ? "HOT"
          : activeDays7 >= 3
            ? "WATCH"
            : "QUIET"
      : "QUIET";

    points.push({
      dateKey,
      posts7,
      activeDays7,
      maxStreak7,
      dayStreak,
      close,
      dma20,
      above20Dma,
      state,
      threeDayStreak: dayStreak === 3,
      hotStart: state === "HOT" && priorState !== "HOT",
      saturationStart: state === "SATURATION" && priorState !== "SATURATION",
    });
    priorState = state;
  }
  return points;
}
