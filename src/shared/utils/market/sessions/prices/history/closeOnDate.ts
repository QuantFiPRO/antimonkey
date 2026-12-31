/**
 * The daily close on a given day, for lists that pin a record to a date.
 *
 * Pure functions only. Keys are ET session dates, "YYYY-MM-DD", the frame
 * `toSessionDate` puts every daily bar in.
 */
import { toSessionDate } from "../../../historical/historical";

export interface DailyClose {
  /** ET session date, "YYYY-MM-DD". */
  date: string;
  close: number;
}

/**
 * A market closure never runs longer than this many calendar days (the 2001
 * closure ran 6 from the prior close). A gap past it is missing data, not a
 * closed market, so no close is carried across it.
 */
const MAX_CLOSE_LOOKBACK_DAYS = 7;

/**
 * The ET calendar date of a timestamp. Accepts PocketBase's
 * "2026-09-04 12:30:21.000Z" (space, not "T"), ISO, or a bare date.
 */
export function etDayKey(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  if (!text) return "";
  return toSessionDate(text.replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T"));
}

function daysBetween(fromKey: string, toKey: string): number {
  const from = Date.parse(`${fromKey}T00:00:00Z`);
  const to = Date.parse(`${toKey}T00:00:00Z`);
  return Math.round((to - from) / 86_400_000);
}

/**
 * The bar for `dateKey`, or — when that day did not trade — the most recent
 * bar before it, as long as it is no more than `maxLookbackDays` earlier.
 * `bars` must be sorted ascending by date. Null when nothing qualifies.
 */
export function closeOnOrBefore<T extends DailyClose>(
  bars: readonly T[],
  dateKey: string,
  maxLookbackDays = MAX_CLOSE_LOOKBACK_DAYS,
): T | null {
  if (!dateKey || bars.length === 0) return null;

  // Last index whose date is <= dateKey.
  let lo = 0;
  let hi = bars.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].date <= dateKey) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (found < 0) return null;
  const bar = bars[found];
  if (!(bar.close > 0) || daysBetween(bar.date, dateKey) > maxLookbackDays) return null;
  return bar;
}

/** "$4.62", or "—" when there is no usable close. */
export function formatClose(close: number | null | undefined): string {
  return typeof close === "number" && Number.isFinite(close) && close > 0
    ? `$${close.toFixed(2)}`
    : "N/A";
}
