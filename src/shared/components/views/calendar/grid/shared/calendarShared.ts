/** The image lightbox sits above every other overlay in the app. */
export const SPOTLIGHT_Z = 99998;

// Calendar constants and day-bucketing, shared by the page, the day modal, and
// the 4K export so none of them drifts from the others.
import type { DailyPrice, TimelineRecord } from "../../../../../support/model/types";
import { MARKET_DOWN, MARKET_UP } from "../../../../../support/theme/market/marketColors";

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const DAY_HEADERS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The one ordered list of event types — feeds the export legend, the type
 *  dropdown, and the colors. Order is the legend/dropdown display order. */
export const EVENT_TYPES = [
  { key: "conference", label: "Conference",   color: "#60a5fa" },
  { key: "interview",  label: "Interview",    color: "#38bdf8" },
  { key: "pt",         label: "Price Target", color: "#f59e0b" },
  { key: "insider_buy",  label: "Insider buy",  color: MARKET_UP },
  { key: "insider_sell", label: "Insider sell", color: MARKET_DOWN },
  { key: "earnings",   label: "Earnings",     color: "#22d3ee" },
  // Neutral on purpose: news is the default, most common type, and red belongs to
  // insider sells and down days.
  { key: "news",       label: "News",         color: "#e4e4e7" },
  { key: "macro",      label: "Macro",        color: "#a855f7" },
  { key: "investor",   label: "Investor",     color: "#7dd3fc" },
  { key: "tung",       label: "Tungsten",     color: "#b45309" },
  { key: "13f",        label: "13F",          color: "#FACC15" },
  { key: "facebook",   label: "Facebook",     color: "#1877f2" },
  // Manual timeline entries only; independent of the tracked-account X feed.
  { key: "twitter",    label: "Twitter",      color: "#9a9a9a" },
] as const;

export type EventType = (typeof EVENT_TYPES)[number]["key"];

export const EVENT_COLORS = Object.fromEntries(
  EVENT_TYPES.map((t) => [t.key, t.color]),
) as Record<EventType, string>;

export const DEFAULT_EVENT_TYPE: EventType = "news";

const SELL_WORDS = /\b(sell|sells|selling|sold|sale|sales)\b/i;
const BUY_WORDS = /\b(buy|buys|buying|bought|purchase|purchases|purchased|purchasing)\b/i;

/** Existing records carry `type: ""`, which has always rendered as news. The
 *  older single `insider` type reads as a buy unless its title only sells. */
export function getEventType(ev: { type: string; event?: string }): EventType {
  if (ev.type === "insider") {
    const title = ev.event ?? "";
    return SELL_WORDS.test(title) && !BUY_WORDS.test(title) ? "insider_sell" : "insider_buy";
  }
  return Object.prototype.hasOwnProperty.call(EVENT_COLORS, ev.type) ? (ev.type as EventType) : DEFAULT_EVENT_TYPE;
}

/** One month of the grid. Generic over the item type so the Twitter calendar
 *  shares the exact same bucketing as the timeline calendar. */
export interface GridMonth<T> {
  year: number;
  month: number;
  label: string;
  days: (GridDay<T> | null)[];
  eventCount: number;
}

export interface GridDay<T> {
  day: number;
  dayOfWeek: number;
  events: T[];
  price?: DailyPrice;
  holiday?: string;
  opex?: boolean;
  isToday?: boolean;
}

export type MonthData = GridMonth<TimelineRecord>;
export type DayCell = GridDay<TimelineRecord>;

/** An existing desktop event opens for editing; several events need an explicit choice. */
export function calendarDayAction(canEdit: boolean, eventCount: number): "add" | "edit" | "list" | null {
  if (canEdit) return eventCount === 0 ? "add" : eventCount === 1 ? "edit" : "list";
  return eventCount > 0 ? "list" : null;
}

export interface MonthRange {
  start: { year: number; month: number };
  end: { year: number; month: number };
}

/** The timeline calendar's fixed window (month is 0-indexed). */
export const TIMELINE_RANGE: MonthRange = { start: { year: 2023, month: 7 }, end: { year: 2026, month: 11 } };

/** US stock market holidays (month is 1-indexed) */
export const HOLIDAYS: Record<string, string> = {
  // 2023
  "2023-09-04": "Labor Day",
  "2023-11-23": "Thanksgiving",
  "2023-12-25": "Christmas",
  // 2024
  "2024-01-01": "New Year's Day",
  "2024-01-15": "MLK Day",
  "2024-02-19": "Presidents' Day",
  "2024-03-29": "Good Friday",
  "2024-05-27": "Memorial Day",
  "2024-06-19": "Juneteenth",
  "2024-07-04": "Independence Day",
  "2024-09-02": "Labor Day",
  "2024-11-28": "Thanksgiving",
  "2024-12-25": "Christmas",
  // 2025
  "2025-01-01": "New Year's Day",
  "2025-01-20": "MLK Day",
  "2025-02-17": "Presidents' Day",
  "2025-04-18": "Good Friday",
  "2025-05-26": "Memorial Day",
  "2025-06-19": "Juneteenth",
  "2025-07-04": "Independence Day",
  "2025-09-01": "Labor Day",
  "2025-11-27": "Thanksgiving",
  "2025-12-25": "Christmas",
  // 2026
  "2026-01-01": "New Year's Day",
  "2026-01-19": "MLK Day",
  "2026-02-16": "Presidents' Day",
  "2026-04-03": "Good Friday",
  "2026-05-25": "Memorial Day",
  "2026-06-19": "Juneteenth",
  "2026-07-03": "Independence Day",
  "2026-09-07": "Labor Day",
  "2026-11-26": "Thanksgiving",
  "2026-12-25": "Christmas",
};

/** Monthly options expiration (3rd Friday of each month) */
const OPEX_DATES = new Set([
  "2024-01-19", "2024-02-16", "2024-03-15", "2024-04-19", "2024-05-17", "2024-06-21",
  "2024-07-19", "2024-08-16", "2024-09-20", "2024-10-18", "2024-11-15", "2024-12-20",
  "2025-01-17", "2025-02-21", "2025-03-21", "2025-04-17", "2025-05-16", "2025-06-20",
  "2025-07-18", "2025-08-15", "2025-09-19", "2025-10-17", "2025-11-21", "2025-12-19",
  "2026-01-16", "2026-02-20", "2026-03-20",
  "2026-04-17", "2026-05-15", "2026-06-18", "2026-07-17", "2026-08-21", "2026-09-18",
  "2026-10-16", "2026-11-20", "2026-12-18",
]);

/** Buckets `items` into calendar months by the "YYYY-MM-DD" key `dateKeyOf`
 *  returns. The key is used verbatim (never parsed into a Date), so callers
 *  decide the timezone semantics: the timeline uses the stored UTC date, the
 *  Twitter page the local publish day. Items keep their input order inside a day. */
export function buildMonthGrid<T>(
  items: T[],
  dateKeyOf: (item: T) => string,
  range: MonthRange,
  prices: Map<string, DailyPrice> = new Map(),
  now: Date = new Date(),
): GridMonth<T>[] {
  const itemsByDate = new Map<string, T[]>();
  for (const item of items) {
    const key = dateKeyOf(item);
    const [ey, em, ed] = key.split("-").map(Number);
    if (!ey || !em || !ed) continue;
    const norm = `${ey}-${em - 1}-${ed}`;
    const arr = itemsByDate.get(norm) || [];
    arr.push(item);
    itemsByDate.set(norm, arr);
  }

  const months: GridMonth<T>[] = [];
  const todayY = now.getFullYear();
  const todayM = now.getMonth();
  const todayD = now.getDate();
  const { start, end } = range;

  let y = start.year;
  let m = start.month;
  while (y < end.year || (y === end.year && m <= end.month)) {
    const firstDay = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const days: (GridDay<T> | null)[] = [];
    let eventCount = 0;

    for (let i = 0; i < firstDay; i++) days.push(null);

    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${y}-${m}-${d}`;
      const dayEvents = itemsByDate.get(key) || [];
      eventCount += dayEvents.length;
      const dow = new Date(y, m, d).getDay();
      const dateKey = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const holiday = HOLIDAYS[dateKey];
      const opex = OPEX_DATES.has(dateKey);
      const isToday = y === todayY && m === todayM && d === todayD;
      days.push({ day: d, dayOfWeek: dow, events: dayEvents, price: prices.get(dateKey), holiday, opex, isToday });
    }

    months.push({ year: y, month: m, label: `${MONTH_NAMES[m]} ${y}`, days, eventCount });
    m++;
    if (m > 11) { m = 0; y++; }
  }

  return months;
}

/** Timeline events are bucketed by the raw UTC date portion of `date` (see
 *  utils/calendarDate for why that is deliberate). */
export function buildMonths(events: TimelineRecord[], prices: Map<string, DailyPrice>): MonthData[] {
  return buildMonthGrid(events, (e) => e.date.substring(0, 10), TIMELINE_RANGE, prices);
}

export function gridRows(month: GridMonth<unknown>, weekdaysOnly = false): number {
  const last = month.days[month.days.length - 1];
  return Math.ceil(month.days.length / 7) - (weekdaysOnly && last?.dayOfWeek === 0 ? 1 : 0);
}

/** What the create/edit dialog takes. The dialog itself is desktop-only; the
 *  contract (pageData/contract.ts) carries it so Calendar can stay data-layer free. */
export interface CalendarDayModalProps {
  cell: DayCell;
  dateKey: string;
  cellSize: { width: number; height: number } | null;
  initialEditingId?: string | null;
  onClose: () => void;
  onCreated: (rec: TimelineRecord) => void;
  onUpdated: (rec: TimelineRecord) => void;
  onDeleted: (id: string) => void;
}
