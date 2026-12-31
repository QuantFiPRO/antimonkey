import { sameEtSession, type ChartBar } from "../../../../shared/utils/chart/series/chartSeriesTiers";

const clampPct = (value: number) => Math.min(100, Math.max(0, value));

export function gaugePosition(value: number, min: number, max: number) {
  return max > min ? clampPct((value - min) / (max - min) * 100) : 50;
}

const valid = (value: number | null | undefined): value is number => value != null && Number.isFinite(value) && value > 0;

const DAY = 86_400_000;

/** High and low of daily bars over the trailing year, or null when the
 * history does not actually reach back that far. */
export function fiftyTwoWeekRange(bars: readonly ChartBar[], now: number, today?: { low: number; high: number } | null) {
  const start = now - 365 * DAY;
  const year = bars.filter(bar => bar.time >= start && bar.time <= now && valid(bar.low) && valid(bar.high));
  if (!year.length || year[0].time > start + 14 * DAY) return null;
  let low = Math.min(...year.map(bar => bar.low)), high = Math.max(...year.map(bar => bar.high));
  if (today && valid(today.low) && valid(today.high)) { low = Math.min(low, today.low); high = Math.max(high, today.high); }
  return { low, high };
}

/** The last `count` completed sessions' volumes followed by today's, with the
 * average of the completed ones. Today's own daily bar (partial or final) is
 * replaced by the quote's figure so the two can never disagree. */
export function recentVolumes(bars: readonly ChartBar[], session: number, today: number, count = 30) {
  const past = bars
    .filter(bar => bar.time <= session && !sameEtSession(bar.time, session) && valid(bar.volume))
    .sort((a, b) => a.time - b.time)
    .slice(-count)
    .map(bar => bar.volume);
  const average = past.length >= count ? past.reduce((sum, value) => sum + value, 0) / past.length : null;
  return { past, today: valid(today) ? today : 0, average };
}

export function formatShares(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}
