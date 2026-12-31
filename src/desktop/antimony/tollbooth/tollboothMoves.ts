// Timeline events joined to UAMY session closes: one stick per lane and session.
import type { TimelineRecord } from "../../../shared/support/model/types";
import { LANES, classifyEvent, type LaneKey } from "./tollboothLanes";
import { dayNumber, isoFromDayNumber } from "./tollboothMarket";

const ET_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

/** The session an event belongs to, as a US Eastern date. At or after 16:00 ET the next day is the first that can react. */
export function eventSessionDate(stamp: string): string | null {
  if (!stamp) return null;
  const date = new Date(stamp.includes("T") ? stamp : stamp.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(ET_PARTS.formatToParts(date).map((p) => [p.type, p.value]));
  const iso = `${parts.year}-${parts.month}-${parts.day}`;
  return Number(parts.hour) >= 16 ? isoFromDayNumber(dayNumber(iso) + 1) : iso;
}

export interface DailyClose {
  date: string;
  close: number;
}

export interface ReactionEvent {
  id: string;
  title: string;
  detail: string;
  stamp: string;
}

export interface ReactionStick {
  lane: LaneKey;
  session: string;
  ret: number;
  events: ReactionEvent[];
}

export interface LaneSummary {
  key: LaneKey;
  label: string;
  short: string;
  sessions: number;
  events: number;
  avgRet: number;
  upShare: number;
  avgAbs: number;
  /** avgAbs over UAMY's typical absolute session move in the same window. */
  intensity: number;
}

export interface ReactionModel {
  sticks: ReactionStick[];
  lanes: LaneSummary[];
  baselineAbs: number;
  start: string;
  end: string;
  closes: DailyClose[];
  excluded: number;
}

function lowerBound(closes: readonly DailyClose[], date: string): number {
  let lo = 0;
  let hi = closes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (closes[mid].date < date) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

type Row = Pick<TimelineRecord, "id" | "date" | "event" | "notes" | "type">;

/** Events sharing a lane and a session become one stick, so a cluster of same-day notes counts once. */
export function buildReactions(rows: readonly Row[], closesIn: readonly DailyClose[], since = ""): ReactionModel {
  const closes = [...closesIn].filter((c) => c.close > 0).sort((a, b) => a.date.localeCompare(b.date));
  const grouped = new Map<string, ReactionStick>();
  let excluded = 0;
  for (const row of rows) {
    const lane = classifyEvent(row);
    if (lane === null) continue;
    if (lane === "tape") { excluded += 1; continue; }
    const session = eventSessionDate(row.date);
    if (!session || session < since) continue;
    const index = lowerBound(closes, session);
    if (index <= 0 || index >= closes.length) continue;
    const bar = closes[index];
    if (dayNumber(bar.date) - dayNumber(session) > 5) continue;
    const key = `${lane}|${bar.date}`;
    const title = (row.event ?? "").trim() || (row.notes ?? "").trim();
    const detail = (row.event ?? "").trim() ? (row.notes ?? "").trim() : "";
    const event: ReactionEvent = { id: row.id, title, detail, stamp: row.date };
    const existing = grouped.get(key);
    if (existing) existing.events.push(event);
    else grouped.set(key, { lane, session: bar.date, ret: bar.close / closes[index - 1].close - 1, events: [event] });
  }

  const sticks = [...grouped.values()].sort((a, b) => a.session.localeCompare(b.session));
  const start = sticks[0]?.session ?? closes[0]?.date ?? "";
  const end = closes[closes.length - 1]?.date ?? "";
  const from = Math.max(1, lowerBound(closes, start));
  let absSum = 0;
  let absCount = 0;
  for (let i = from; i < closes.length; i += 1) {
    absSum += Math.abs(closes[i].close / closes[i - 1].close - 1);
    absCount += 1;
  }
  const baselineAbs = absCount ? absSum / absCount : 0;

  const lanes = LANES.map(({ key, label, short }) => {
    const mine = sticks.filter((s) => s.lane === key);
    const n = mine.length;
    const avgAbs = n ? mine.reduce((sum, s) => sum + Math.abs(s.ret), 0) / n : 0;
    return {
      key, label, short,
      sessions: n,
      events: mine.reduce((sum, s) => sum + s.events.length, 0),
      avgRet: n ? mine.reduce((sum, s) => sum + s.ret, 0) / n : 0,
      upShare: n ? mine.filter((s) => s.ret > 0).length / n : 0,
      avgAbs,
      intensity: baselineAbs > 0 ? avgAbs / baselineAbs : 0,
    };
  });

  return { sticks, lanes, baselineAbs, start, end, closes: closes.slice(Math.max(0, from - 1)), excluded };
}
