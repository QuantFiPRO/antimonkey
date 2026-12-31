import { DAY_MS, dateBounds, dayTime } from "../model";
import { FOUNDRY_LEDGER, FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";

/**
 * V16 playback pacing. History normally advances at one pace (20 s per month at 1×). Before
 * April 2025 a few stretches run at a different pace:
 *
 * - quiet stretches with no milestone run a little faster (about 1.5×);
 * - the documented window of the November 2024 DoD visit runs much slower, so the illustrated
 *   visit plays at walking pace inside the week the call dates it to.
 *
 * Pacing multiplies the reader's chosen speed; it never changes it, and seeking is untouched (a
 * seek sets the date directly). Site activity is timed in activity seconds, which advance at the
 * same real-time rate whatever the pacing: a slowed week does not slow the cars down. Every segment
 * ends before `PACING_EPOCH` (April 1, 2025, the V15 activity epoch), so activity time on and after
 * it is exactly V15's linear clock and the 2025–2028 choreography is unchanged.
 */
export interface PacingSegment {
  readonly from: number; readonly to: number;
  /** History speed relative to the normal pace (2 = twice as fast). */
  readonly rate: number;
  readonly reason: string;
  /** A milestone window the segment features: the playback date reads as that window inside it. */
  readonly eventId?: string;
}
/** Activity seconds per historical day at the normal pace (20 s per 30.4375 days). */
export const ACTIVITY_PER_DAY = 20 / 30.4375;
export const PACING_EPOCH = dayTime("2025-04-01");
const event = (id: string) => {
  const found = FOUNDRY_LEDGER.find(item => item.id === id);
  if (!found) throw new Error(`Pacing needs ledger event ${id}`);
  return found;
};
const [VISIT_FROM, VISIT_TO] = dateBounds(event("dod-visit").when);
/**
 * Activity seconds the DoD visit window lasts (the illustrated arrival, greeting, visit and departure,
 * with margins). The visit is drawn inside the window; the dock names the window, never a day.
 */
export const VISIT_ACTIVITY_SECONDS = 82;
/** The site-day second the timeline opens on (blenderActivity SITE_DAY = 120): late morning, with
 * people already about and the next arrivals moments away (see blenderActivity's opening notes). */
export const OPENING_SITE_SECOND = 49;
export const SITE_DAY_SECONDS = 120;

/** Activity seconds a span of history takes at a constant rate. */
const activity = (from: number, to: number, rate: number) => (to - from) / DAY_MS * ACTIVITY_PER_DAY / rate;
function build(winterRate: number): PacingSegment[] {
  return [
    { from: dayTime("2024-08-22"), to: dayTime("2024-09-12"), rate: 1.6, reason: "Quiet weeks before China's licensing takes effect." },
    { from: dayTime("2024-09-19"), to: dayTime("2024-10-08"), rate: 1.6, reason: "Quiet weeks before the concept paper." },
    { from: VISIT_FROM, to: VISIT_TO, rate: (VISIT_TO - VISIT_FROM) / DAY_MS * ACTIVITY_PER_DAY / VISIT_ACTIVITY_SECONDS, reason: "The documented week of the DoD visit, slowed so the illustrated visit plays at walking pace.", eventId: "dod-visit" },
    { from: dayTime("2024-12-12"), to: dayTime("2025-03-20"), rate: winterRate, reason: "The quiet first winter, a little faster." },
  ];
}
/** Activity seconds from `at` to the epoch under a segment list (positive for `at` before it). */
function secondsToEpoch(at: number, segments: readonly PacingSegment[]): number {
  let total = 0, cursor = Math.min(at, PACING_EPOCH);
  for (const segment of segments) {
    if (segment.to <= cursor) continue;
    const from = Math.max(cursor, segment.from);
    if (from > cursor) total += activity(cursor, from, 1);
    total += activity(from, segment.to, segment.rate);
    cursor = segment.to;
  }
  return total + activity(cursor, PACING_EPOCH, 1);
}
/**
 * The winter rate is the one free parameter: it is chosen (near 1.5×) so the timeline's first frame
 * lands on `OPENING_SITE_SECOND` of a site day. Deterministic; computed once at load.
 */
function solveWinterRate(start: number): number {
  const at = (rate: number) => secondsToEpoch(start, build(rate));
  let best = NaN, bestError = Infinity;
  for (let lap = 1; lap <= 4; lap++) {
    // Target activity time at the start: -(120 n - phase) for some whole number of site days n.
    const target = lap * SITE_DAY_SECONDS - OPENING_SITE_SECOND;
    let lo = 1.25, hi = 1.8;
    if ((at(lo) - target) * (at(hi) - target) > 0) continue;
    for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if ((at(lo) - target) * (at(mid) - target) <= 0) hi = mid; else lo = mid; }
    const rate = (lo + hi) / 2, error = Math.abs(rate - 1.5);
    if (error < bestError) { best = rate; bestError = error; }
  }
  if (!Number.isFinite(best)) throw new Error("No winter pace near 1.5x opens the timeline on its site-day second");
  return best;
}
/** Builds the pacing for a playback start date. */
export function foundryPacing(start: number): Pacing {
  const segments = build(solveWinterRate(start));
  for (const segment of segments) if (!(segment.to <= PACING_EPOCH && segment.from < segment.to && segment.rate > 0)) throw new Error("Invalid pacing segment");
  return new Pacing(segments);
}

export class Pacing {
  constructor(readonly segments: readonly PacingSegment[] = []) {}
  /** History speed multiplier at a date. */
  rate(at: number): number {
    for (const segment of this.segments) if (at >= segment.from && at < segment.to) return segment.rate;
    return 1;
  }
  /** The featured segment containing `at`, if any. */
  featured(at: number): PacingSegment | null {
    for (const segment of this.segments) if (segment.eventId && at >= segment.from && at < segment.to) return segment;
    return null;
  }
  /**
   * Advances a date by `units` of normal-pace history (ms), crossing segment boundaries exactly.
   * Pure: playback integrates frames through it.
   */
  advance(at: number, units: number): number {
    let time = at, left = units;
    while (left > 0) {
      const rate = this.rate(time), boundary = this.nextBoundary(time);
      const room = (boundary - time) / rate;
      if (left <= room) return time + left * rate;
      time = boundary; left -= room;
    }
    return time;
  }
  /** Normal-pace history (ms) needed to go from `a` to `b` (b >= a). */
  units(a: number, b: number): number {
    let time = a, total = 0;
    while (time < b) {
      const boundary = Math.min(b, this.nextBoundary(time));
      total += (boundary - time) / this.rate(time); time = boundary;
    }
    return total;
  }
  private nextBoundary(at: number): number {
    let next = Infinity;
    for (const segment of this.segments) {
      if (segment.from > at) next = Math.min(next, segment.from);
      else if (segment.to > at) next = Math.min(next, segment.to);
    }
    return next;
  }
  /**
   * Activity seconds at a date: V15's linear clock from the epoch on; before it, the same clock
   * run through the pacing (one activity second per unit of real time at any history speed).
   */
  activitySeconds(at: number): number {
    if (at >= PACING_EPOCH) return activity(PACING_EPOCH, at, 1);
    return -this.units(at, PACING_EPOCH) / DAY_MS * ACTIVITY_PER_DAY;
  }
  /** The date at a number of activity seconds (inverse of `activitySeconds`). */
  activityAt(seconds: number): number {
    if (seconds >= 0) return PACING_EPOCH + seconds / ACTIVITY_PER_DAY * DAY_MS;
    // Walk back from the epoch through the segments, latest first.
    let time = PACING_EPOCH, left = -seconds / ACTIVITY_PER_DAY * DAY_MS;
    const segments = [...this.segments].sort((a, b) => b.to - a.to);
    for (const segment of segments) {
      if (segment.to < time) { const gap = time - segment.to; if (left <= gap) return time - left; left -= gap; time = segment.to; }
      const span = (time - segment.from) / segment.rate;
      if (left <= span) return time - left * segment.rate;
      left -= span; time = segment.from;
    }
    return time - left;
  }
}
/** The Foundry timeline's pacing (playback, activity time and the dock's date readout share it). */
export const FOUNDRY_PACING = foundryPacing(dayTime(FOUNDRY_RANGE.start));
