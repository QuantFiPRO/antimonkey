import { HOLIDAYS } from "../../../components/views/calendar/grid/shared/calendarShared";
import { etSessionSpan } from "../options/flow/optionsFlow";

export type TradingSegment = "premarket" | "regular" | "afterhours" | "overnight";
const MINUTE = 60_000;
const DAY = 86_400_000;
const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateCache = new Map<number, { key: string; minutes: number }>();
export function easternClock(time: number) {
  const minute = Math.floor(time / MINUTE);
  const cached = dateCache.get(minute);
  if (cached) return cached;
  const parts = clock.formatToParts(time);
  const value = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  const result = { key: `${part("year")}-${part("month")}-${part("day")}`, minutes: value("hour") * 60 + value("minute") };
  if (dateCache.size > 16_000) dateCache.clear();
  dateCache.set(minute, result);
  return result;
}
export function shiftSessionKey(key: string, days: number) { return new Date(Date.parse(key) + days * DAY).toISOString().slice(0, 10); }
export function isTradingDate(key: string): boolean {
  const day = new Date(key).getUTCDay();
  if (day === 0 || day === 6 || HOLIDAYS[key] || key === "2025-01-09") return false;
  const year = Number(key.slice(0, 4));
  let holidays = holidayCache.get(year);
  if (!holidays) {
    const stamp = (month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
    const observed = (month: number, day: number) => {
      const date = stamp(month, day), dow = new Date(date).getUTCDay();
      return shiftSessionKey(date, dow === 6 ? -1 : dow === 0 ? 1 : 0);
    };
    const nthMonday = (month: number, n: number) => { const dow = new Date(stamp(month, 1)).getUTCDay(); return stamp(month, 1 + (8 - dow) % 7 + (n - 1) * 7); };
    const thanksgiving = stamp(11, 1 + (11 - new Date(stamp(11, 1)).getUTCDay()) % 7 + 21);
    // Gregorian Easter → Good Friday. Calendar-only arithmetic is independent of host timezone.
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easterMonth = Math.floor((h + l - 7 * m + 114) / 31), easterDay = (h + l - 7 * m + 114) % 31 + 1;
    const mayLast = stamp(5, 31), mayDow = new Date(mayLast).getUTCDay();
    const newYear = stamp(1, 1);
    holidays = new Set([new Date(newYear).getUTCDay() === 0 ? shiftSessionKey(newYear, 1) : newYear,
      nthMonday(1, 3), nthMonday(2, 3), shiftSessionKey(stamp(easterMonth, easterDay), -2),
      shiftSessionKey(mayLast, -((mayDow + 6) % 7)), ...(year >= 2022 ? [observed(6, 19)] : []),
      observed(7, 4), nthMonday(9, 1), thanksgiving, observed(12, 25)]);
    holidayCache.set(year, holidays);
  }
  return !holidays.has(key);
}
const holidayCache = new Map<number, Set<string>>();
/** Known exchange early closes, in ET; provider observations never get shifted to these times. */
export function regularCloseMinute(key: string): number {
  if (!isTradingDate(key)) return 960;
  const date = new Date(key), month = date.getUTCMonth(), day = date.getUTCDate(), dow = date.getUTCDay();
  if ((month === 10 && dow === 5 && day >= 23 && day <= 29)
    || (month === 11 && day === 24)
    || (month === 6 && day === 3)) return 780;
  return 960;
}
export function sessionSchedule(key: string) {
  const { open } = etSessionSpan(key);
  const midnight = open - 570 * MINUTE;
  const close = midnight + regularCloseMinute(key) * MINUTE;
  return { key, midnight, pre: midnight + 240 * MINUTE, open, close,
    post: midnight + (regularCloseMinute(key) === 780 ? 1020 : 1200) * MINUTE };
}
/** Evening observations belong to the next trading day, including Sunday→Monday. */
export function tradingDateKey(time: number): string {
  const { key, minutes } = easternClock(time);
  if (minutes < 1200) return key;
  let next = shiftSessionKey(key, 1);
  while (!isTradingDate(next)) next = shiftSessionKey(next, 1);
  return next;
}
export function tradingSegment(time: number): TradingSegment {
  const { key, minutes } = easternClock(time);
  const close = regularCloseMinute(key);
  if (!isTradingDate(key) || minutes < 240 || minutes >= (close === 780 ? 1020 : 1200)) return "overnight";
  if (minutes < 570) return "premarket";
  return minutes < close ? "regular" : "afterhours";
}
export function activeTradingSegment(now: number, overnightSupported = false): TradingSegment | null {
  const { key, minutes } = easternClock(now);
  if (isTradingDate(key) && minutes >= 240 && minutes < (regularCloseMinute(key) === 780 ? 1020 : 1200)) return tradingSegment(now);
  const overnightWindow = minutes < 240 ? isTradingDate(key) : minutes >= 1200 && isTradingDate(shiftSessionKey(key, 1));
  return overnightSupported && overnightWindow ? "overnight" : null;
}
export interface SessionModel {
  start: number; end: number; key: string;
  spans: Array<{ segment: TradingSegment; start: number; end: number; observed: boolean; active: boolean; fractionStart: number; fractionEnd: number }>;
}
/** Premarket's share of the 1D width. Present, but compact. */
const PREMARKET_SHARE = 0.15;
/**
 * How that share is spread over premarket's own clock: width per minute in each window, counted
 * from the 4:00 AM start. Quotes are thinnest early, so 4–6 AM is squeezed hardest while the busier
 * 6–8 AM and 8 AM-to-open stretches get progressively more. Only widths change, never the order.
 */
const PREMARKET_WINDOWS = [{ untilMinutes: 120, density: 0.3 }, { untilMinutes: 240, density: 1 }, { untilMinutes: Infinity, density: 1.4 }];
const premarketDensity = (minutesIn: number) => PREMARKET_WINDOWS.find(window => minutesIn < window.untilMinutes)!.density;
/** Only observed extended sessions enlarge the regular domain. Empty time carries no price line. */
export function buildSessionModel(points: readonly { x: number }[], now: number): SessionModel | null {
  if (!points.length) return null;
  const key = tradingDateKey(points[points.length - 1].x), schedule = sessionSchedule(key);
  const observed = new Set(points.map(p => tradingSegment(p.x)));
  const first = points[0].x, last = points[points.length - 1].x;
  const start = Math.min(observed.has("premarket") ? schedule.pre : schedule.open, first);
  const end = Math.max(observed.has("afterhours") ? schedule.post : schedule.close, last);
  const active = activeTradingSegment(now, observed.has("overnight"));
  // Premarket is cut at its density windows; the pieces are still premarket and still contiguous.
  const windowEdges = observed.has("premarket") ? PREMARKET_WINDOWS.slice(0, -1).map(window => schedule.pre + window.untilMinutes * MINUTE) : [];
  const bounds = [start, schedule.pre, ...windowEdges, schedule.open, schedule.close, schedule.post, end].filter(t => t >= start && t <= end);
  const unique = [...new Set(bounds)].sort((a, b) => a - b);
  const spans = unique.slice(0, -1).map((time, i) => {
    const segment = tradingSegment(time + (unique[i + 1] - time) / 2);
    return { segment, start: time, end: unique[i + 1], observed: observed.has(segment), active: segment === active && key === tradingDateKey(now), fractionStart: 0, fractionEnd: 0 };
  });
  // Display time is intentionally compressed, while source timestamps stay intact.
  // Premarket always receives its compact share; the regular session dominates the remainder.
  const weight = (span: typeof spans[number]) => (span.end - span.start) * (span.segment === "premarket" ? premarketDensity((span.start - schedule.pre) / MINUTE) : 1);
  const durations = new Map<TradingSegment, number>();
  for (const span of spans) durations.set(span.segment, (durations.get(span.segment) ?? 0) + weight(span));
  const weights = { premarket: 0, regular: 1, afterhours: 0.25, overnight: 0.16 };
  let preWidth = durations.has("premarket") ? PREMARKET_SHARE : 0;
  const otherWeight = [...durations.keys()].reduce((sum, segment) => sum + weights[segment], 0);
  // Keep regular and overnight allocations unchanged and redistribute only the
  // pre/post space, so a full after-hours session is 67.5% of premarket.
  const postWidth = durations.has("afterhours") ? (1 - preWidth) * weights.afterhours / otherWeight : 0;
  const combined = preWidth + postWidth;
  if (preWidth && postWidth) preWidth = combined / 1.675;
  let fraction = 0;
  for (const span of spans) {
    const width = span.segment === "premarket" ? preWidth : span.segment === "afterhours" && preWidth ? combined - preWidth
      : (1 - (durations.has("premarket") ? PREMARKET_SHARE : 0)) * weights[span.segment] / otherWeight;
    span.fractionStart = fraction;
    fraction += width * weight(span) / durations.get(span.segment)!;
    span.fractionEnd = fraction;
  }
  if (spans.length) spans[spans.length - 1].fractionEnd = 1;
  return { key, start, end, spans };
}
/**
 * Observed sessions that are no longer live, as contiguous display ranges. Neighbouring spans merge
 * so no hairline shows between them, and an edge that meets a non-shaded span is marked to be
 * eased out instead of stepping: the shade reads as sunglasses, not as a new colour block.
 */
export function shadedSessionRanges(model: SessionModel): Array<{ from: number; to: number; featherFrom: boolean; featherTo: boolean }> {
  const shaded = (span?: SessionModel["spans"][number]) => !!span && span.observed && !span.active;
  const ranges: ReturnType<typeof shadedSessionRanges> = [];
  model.spans.forEach((span, i) => {
    if (!shaded(span)) return;
    if (shaded(model.spans[i - 1])) ranges[ranges.length - 1].to = span.fractionEnd;
    else ranges.push({ from: span.fractionStart, to: span.fractionEnd, featherFrom: i > 0, featherTo: false });
    ranges[ranges.length - 1].featherTo = i < model.spans.length - 1 && !shaded(model.spans[i + 1]);
  });
  return ranges;
}
/** Reversible presentation coordinates, including sub-minute hover/drawing precision. */
export function sessionFractionAt(model: SessionModel, time: number): number {
  const span = model.spans.find(s => time <= s.end) ?? model.spans[model.spans.length - 1];
  return span ? span.fractionStart + (time - span.start) / (span.end - span.start) * (span.fractionEnd - span.fractionStart) : 0;
}
export function sessionTimeAt(model: SessionModel, fraction: number): number {
  const span = model.spans.find(s => fraction <= s.fractionEnd) ?? model.spans[model.spans.length - 1];
  return span ? span.start + (fraction - span.fractionStart) / (span.fractionEnd - span.fractionStart) * (span.end - span.start) : model.start;
}
/** A connected premarket path joins sourced vertices only: no synthetic bars or
 * hover observations. Other gaps and all session boundaries remain separate. */
export function observationRuns(points: readonly { x: number }[], intervalMs = MINUTE, connectPremarket = false): Array<{ from: number; to: number; segment: TradingSegment; fill: boolean }> {
  const runs: ReturnType<typeof observationRuns> = [];
  points.forEach((p, i) => {
    const segment = tradingSegment(p.x), last = runs[runs.length - 1];
    if (last && last.segment === segment && (p.x - points[i - 1].x <= intervalMs * 1.5 || (connectPremarket && segment === "premarket"))) last.to = i;
    else runs.push({ from: i, to: i, segment, fill: segment === "premarket" || segment === "regular" });
  });
  return runs;
}
/** Line/fill geometry connects sourced regular prices even when a minute has no
 * observation. 1D Gradient opts into the same continuity for every observed
 * session, sharing boundary vertices. Candle/Volume observations stay disjoint;
 * no timestamps or trades are inserted. */
export function pricePathRuns(points: readonly { x: number }[], intervalMs = MINUTE, allSessions = false): ReturnType<typeof observationRuns> {
  const runs: ReturnType<typeof observationRuns> = [];
  for (const run of observationRuns(points, intervalMs, true)) {
    const last = runs[runs.length - 1];
    if (last && last.segment === run.segment && (allSessions || run.segment === "regular")
      && tradingDateKey(points[last.to].x) === tradingDateKey(points[run.from].x)) last.to = run.to;
    else runs.push(run);
  }
  return runs.map((run, i) => {
    const next = runs[i + 1];
    const connected = next && (allSessions
      ? tradingDateKey(points[run.to].x) === tradingDateKey(points[next.from].x)
        || easternClock(points[run.to].x).key === easternClock(points[next.from].x).key
      : run.segment === "premarket" && next.segment === "regular");
    return { ...run, to: connected ? next.from : run.to, fill: allSessions || run.fill };
  });
}

/** Shade only the completed portion before the latest regular-session boundary. */
export function chartSessionShades(model: SessionModel, now: number) {
  const { open, close } = sessionSchedule(model.key);
  const boundary = now >= close ? close : now >= open ? open : model.start;
  const to = Math.max(0, Math.min(1, sessionFractionAt(model, boundary)));
  return to > 0 ? [{ from: 0, to, featherFrom: false, featherTo: to < 1 }] : [];
}
