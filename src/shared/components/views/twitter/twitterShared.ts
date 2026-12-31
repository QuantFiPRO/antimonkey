// Twitter calendar glue: the same month grid the timeline Calendar uses, fed
// with posts bucketed by their LOCAL publish day and the same UAMY daily prices.
import type { TwitterPost } from "../../../../desktop/api/twitter/twitter";
import type { DailyPrice } from "../../../../desktop/api/markets/market/influxdb";
import { localDateKey, monthRange, postKind, type PostKind } from "../../../utils/features/twitter/calendar/twitterDate";
import type { DayStats, MonthDays } from "../../../utils/features/twitter/analytics/twitterAnalytics";
import { MONTH_NAMES, buildMonthGrid, type GridDay, type GridMonth } from "../calendar/grid/shared/calendarShared";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "2026-09-09" -> "Wednesday, September 9 2026" (built from parts; never parsed as UTC). */
export function longDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return `${WEEKDAYS[dow]}, ${MONTH_NAMES[m - 1]} ${d} ${y}`;
}

/** "2026-09-09" -> "Sep 9" (hover cards, compact rows). */
export function shortDateLabel(dateKey: string): string {
  const [, m, d] = dateKey.split("-").map(Number);
  return `${MONTH_NAMES[m - 1].slice(0, 3)} ${d}`;
}

/** Compact chart tick with its year, so multi-year timelines stay unambiguous. */
export function chartDateLabel(dateKey: string): string {
  const [year, m, d] = dateKey.split("-").map(Number);
  return `${MONTH_NAMES[m - 1].slice(0, 3)} ${d} '${String(year).slice(-2)}`;
}

export type TwitterDay = GridDay<TwitterPost>;
export type TwitterMonth = GridMonth<TwitterPost>;

/** Overview-grid dot / snippet bullet colors, one per post kind. Media kinds
 *  share the interview blue family so a month scan reads "how often did I
 *  post media". */
const KIND_COLORS: Record<PostKind, string> = {
  photo: "#38bdf8",
  video: "#a855f7",
  gif: "#a855f7",
  article: "#7dd3fc",
  link: "#f59e0b",
  quote: "#22d3ee",
  text: "#C7C7C7",
};

export function kindColor(post: TwitterPost): string {
  return KIND_COLORS[postKind(post)];
}

export function buildTwitterMonths(
  posts: TwitterPost[],
  prices: Map<string, DailyPrice> = new Map(),
  now: Date = new Date(),
): TwitterMonth[] {
  const sorted = [...posts].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const keys = sorted.map((p) => localDateKey(p.created_at));
  return buildMonthGrid(sorted, (p) => localDateKey(p.created_at), monthRange(keys, now), prices, now);
}

export function dateKeyFor(month: { year: number; month: number }, day: number): string {
  return `${month.year}-${String(month.month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The month's active days, chronological, straight from the day map. */
export function monthDayStats(month: { year: number; month: number }, dayMap: Map<string, DayStats>): DayStats[] {
  const prefix = `${month.year}-${String(month.month + 1).padStart(2, "0")}-`;
  const out: DayStats[] = [];
  for (const [key, day] of dayMap) {
    if (key.startsWith(prefix) && day.count > 0) out.push(day);
  }
  return out.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export function monthDaysFor(month: { year: number; month: number }, dayMap: Map<string, DayStats>): MonthDays {
  return { year: month.year, month: month.month, days: monthDayStats(month, dayMap) };
}

/** The month before `month` (0-indexed month). */
export function previousMonth(month: { year: number; month: number }): { year: number; month: number } {
  return month.month === 0 ? { year: month.year - 1, month: 11 } : { year: month.year, month: month.month - 1 };
}
