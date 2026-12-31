import { dayTime } from "../../../operations/production/model";
import type { TravelPath } from "../../../operations/playback/activity";
import { CONSTRUCTION_COMPLETE_AT } from "../../../operations/construction/construction";
import type { GroundPoint } from "../../../procedural/terrain/layout/layout";
import { FOUNDRY_PACING } from "../../../operations/production/capacity/pacing";
import { mod, join, chordAngle, legTime, SPEED, wrapAngle, type BlenderActorPose, legDistance, place, walkLeg } from "../motion/blenderActivityMotion";

// =====================================================================================
// V15 site life. The owner found the page "too dead and dim" from October 2026 on, when the
// forecast hid every actor. Generic life now runs through the forecast too: commuters park by the
// process building, people walk between buildings, yard forklifts move bulk bags, a loader works
// beside the feed store and, now and then, a feed delivery comes in. Nothing here implies an
// unreported fact: no product shipment, no furnace state, no dated delivery. Counts are
// illustrative examples, not staffing, shipment or production data.
//
// Time: playback has no time of day (one historical day passes in 0.66 s), so the rhythm is an
// illustrated SITE DAY of 120 activity seconds: cars arrive early in it, a burst of people leaves
// for the yard and the stores ("shift change"), cars leave in its last third, and the final
// seconds are a quiet lull. Every fourth site day is a lighter, weekend-like day. Each trip is
// gated as a whole on the day it starts (by date level and a per-day seed), never per frame.
// =====================================================================================
export const SITE_DAY = 120;
/** Activity scale by date: 0 pre-expansion, 1 construction, 2 commissioned (May 14, 2026), 3 2027, 4 2028. */
const LEVEL_DATES = [dayTime("2025-05-01"), CONSTRUCTION_COMPLETE_AT, dayTime("2027-01-01"), dayTime("2028-01-01")] as const;
export function siteLevel(at: number): number { let level = 0; for (const date of LEVEL_DATES) if (at >= date) level++; return level; }
export const siteDayQuiet = (index: number) => mod(index, 4) === 1;
/** Deterministic 0..1 from two integers (a per-day seed for whole-trip variety). */
export function siteHash(a: number, b: number): number {
  let h = Math.imul(a ^ 0x2c1b3c6d, 0x297a2d39) ^ Math.imul(b + 0x5bd1e995, 0x68e31da4);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ---- geometry helpers (module load only) ----
export const unitOf = ([x, z]: GroundPoint): GroundPoint => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
/** Cubic Bézier between two poses (unit tangents), sampled about every metre. */
export function bezier(a: GroundPoint, ta: GroundPoint, b: GroundPoint, tb: GroundPoint, k = .42): GroundPoint[] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), u = unitOf(ta), v = unitOf(tb), r = d * k;
  const c1: GroundPoint = [a[0] + u[0] * r, a[1] + u[1] * r], c2: GroundPoint = [b[0] - v[0] * r, b[1] - v[1] * r], n = Math.max(6, Math.ceil(d));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, s = 1 - t;
    return [s * s * s * a[0] + 3 * s * s * t * c1[0] + 3 * s * t * t * c2[0] + t * t * t * b[0], s * s * s * a[1] + 3 * s * s * t * c1[1] + 3 * s * t * t * c2[1] + t * t * t * b[1]] as GroundPoint;
  });
}
/** Polyline with each interior corner rounded (quadratic, up to `radius`) and spans split to <= 2 m. */
export function rounded(points: readonly GroundPoint[], radius = 2): GroundPoint[] {
  const out: GroundPoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], [cx, cz] = points[i + 1];
    const la = Math.hypot(bx - ax, bz - az), lc = Math.hypot(cx - bx, cz - bz), r = Math.min(radius, la * .45, lc * .45);
    const p: GroundPoint = [bx + (ax - bx) / la * r, bz + (az - bz) / la * r], q: GroundPoint = [bx + (cx - bx) / lc * r, bz + (cz - bz) / lc * r];
    for (let k = 0; k <= 4; k++) { const t = k / 4, s = 1 - t; out.push([s * s * p[0] + 2 * s * t * bx + t * t * q[0], s * s * p[1] + 2 * s * t * bz + t * t * q[1]]); }
  }
  out.push(points[points.length - 1]);
  const dense: GroundPoint[] = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const [ax, az] = out[i - 1], [bx, bz] = out[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
    for (let k = 1; k <= n; k++) dense.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  return join(dense);
}
/** Arc about `centre`: point = centre + r·(sin φ, cos φ), φ from `from` to `to`. */
export const arc = ([cx, cz]: GroundPoint, r: number, from: number, to: number): GroundPoint[] => Array.from({ length: 13 }, (_, i) => { const f = from + (to - from) * i / 12; return [cx + r * Math.sin(f), cz + r * Math.cos(f)] as GroundPoint; });
const headingOf = (path: TravelPath, at: number, flip: boolean, wheelbase: number) => chordAngle(path, at, wheelbase) + (flip ? Math.PI : 0);

// ---- whole-trip plans: a fixed list of legs, each a pure function of time into the trip ----
const Leg = { Drive: 0, Walk: 1, Hold: 2, Pivot: 3, Lift: 4 } as const;
type Leg = typeof Leg[keyof typeof Leg];
interface PlanLeg {
  leg: Leg; start: number; duration: number; path: TravelPath; from: number; to: number;
  /** Facing toward decreasing path distance. */
  flip: boolean; gear: 1 | -1; ramp: number; wheelbase: number; odo: number;
  mast: number; top: number; loaded: boolean; pick: boolean; work: number; angle0: number; angle1: number; cargo: "bags" | null;
}
export interface SitePlan {
  legs: readonly PlanLeg[]; duration: number;
  /** Seconds into the trip at which each set-down hands over its load (the top of the lift). */
  setDowns: readonly number[];
}
interface LegOptions { wheelbase?: number; mast?: number; loaded?: boolean; cargo?: "bags" | null; ramp?: number; work?: number }
export class PlanBuilder {
  readonly legs: PlanLeg[] = []; duration = 0; odo = 0;
  private path: TravelPath | null = null; private dist = 0; private flip = false; private wheelbase = 3;
  private push(leg: Partial<PlanLeg> & Pick<PlanLeg, "leg" | "duration" | "path">) {
    this.legs.push({ start: this.duration, from: 0, to: 0, flip: false, gear: 1, ramp: 2.4, wheelbase: this.wheelbase, odo: this.odo, mast: 0, top: 0, loaded: false, pick: false, work: 0, angle0: 0, angle1: 0, cargo: null, ...leg });
    this.duration += leg.duration;
  }
  /** Stand at a path distance (sets where the next hold/pivot/lift happens). */
  at(path: TravelPath, at: number, flip: boolean, wheelbase: number) { this.path = path; this.dist = at; this.flip = flip; this.wheelbase = wheelbase; return this; }
  /** Drive from `from` to `to` along `path`; gear -1 reverses (facing away from the travel direction). */
  drive(path: TravelPath, from: number, to: number, gear: 1 | -1, speed: number, o: LegOptions = {}) {
    const distance = Math.abs(to - from), ramp = o.ramp ?? 2.4, wheelbase = o.wheelbase ?? 3, flip = (to < from) !== (gear === -1);
    this.wheelbase = wheelbase;
    this.push({ leg: Leg.Drive, duration: legTime(distance, speed, ramp), path, from, to, flip, gear, ramp, wheelbase, mast: o.mast ?? 0, loaded: o.loaded ?? false, cargo: o.cargo ?? null });
    this.odo += gear * distance; this.path = path; this.dist = to; this.flip = flip;
    return this;
  }
  walk(path: TravelPath, from: number, to: number, speed: number = SPEED.walk) {
    const distance = Math.abs(to - from), flip = to < from;
    this.wheelbase = .5;
    this.push({ leg: Leg.Walk, duration: distance / speed, path, from, to, flip, wheelbase: .5 });
    this.path = path; this.dist = to; this.flip = flip;
    return this;
  }
  hold(duration: number, o: LegOptions = {}) {
    this.push({ leg: Leg.Hold, duration, path: this.path!, from: this.dist, to: this.dist, flip: this.flip, mast: o.mast ?? 0, loaded: o.loaded ?? false, cargo: o.cargo ?? null, work: o.work ?? 0 });
    return this;
  }
  /** Turn on the spot (rear-wheel steer) to face the start of the next leg. */
  pivot(next: TravelPath, nextAt: number, nextFlip: boolean, duration: number, o: LegOptions = {}) {
    const angle0 = headingOf(this.path!, this.dist, this.flip, this.wheelbase), angle1 = headingOf(next, nextAt, nextFlip, this.wheelbase);
    this.push({ leg: Leg.Pivot, duration, path: this.path!, from: this.dist, to: this.dist, flip: this.flip, angle0, angle1: angle0 + wrapAngle(angle1 - angle0), mast: o.mast ?? 0, loaded: o.loaded ?? false, cargo: o.cargo ?? null });
    this.path = next; this.dist = nextAt; this.flip = nextFlip;
    return this;
  }
  /** Raise to `top` and lower to `base`; the load changes hands at the top (pick or set down). */
  lift(pick: boolean, base: number, top: number) {
    this.push({ leg: Leg.Lift, duration: 4, path: this.path!, from: this.dist, to: this.dist, flip: this.flip, mast: base, top, pick, cargo: "bags" });
    return this;
  }
  build(): SitePlan { return { legs: this.legs, duration: this.duration, setDowns: this.legs.filter(leg => leg.leg === Leg.Lift && !leg.pick).map(leg => leg.start + leg.duration / 2) }; }
}
/** Evaluate a plan `k` seconds into the trip. Returns the path distance (for a trailer). */
export function evalPlan(plan: SitePlan, k: number, out: BlenderActorPose): number {
  const legs = plan.legs;
  let i = 0;
  while (i < legs.length - 1 && k >= legs[i].start + legs[i].duration) i++;
  const leg = legs[i], local = Math.max(0, Math.min(leg.duration, k - leg.start));
  out.visible = true; out.cargo = leg.cargo; out.mast = leg.mast; out.loaded = leg.loaded; out.work = leg.work;
  switch (leg.leg) {
    case Leg.Drive: {
      const along = legDistance(Math.abs(leg.to - leg.from), leg.duration, local, leg.ramp), s = leg.from + Math.sign(leg.to - leg.from) * along;
      place(leg.path, s, out, leg.flip, leg.wheelbase);
      if (leg.flip) out.steer = -out.steer;
      out.odometer = leg.odo + leg.gear * along; out.traveling = local < leg.duration;
      return s;
    }
    case Leg.Walk: {
      const walked = walkLeg(Math.abs(leg.to - leg.from), leg.duration, local, out), s = leg.from + Math.sign(leg.to - leg.from) * walked;
      place(leg.path, s, out, leg.flip, .5); out.pitch = 0; out.steer = 0;
      out.traveling = local < leg.duration; out.walk = walked / .78 * Math.PI;
      return s;
    }
    case Leg.Pivot: {
      place(leg.path, leg.from, out, leg.flip, leg.wheelbase); out.steer = 0; out.odometer = leg.odo;
      const u = local / leg.duration, e = u * u * (3 - 2 * u);
      out.angle = leg.angle0 + (leg.angle1 - leg.angle0) * e; out.traveling = true;
      return leg.from;
    }
    case Leg.Lift: {
      place(leg.path, leg.from, out, leg.flip, leg.wheelbase); out.steer = 0; out.odometer = leg.odo;
      const u = local / leg.duration;
      out.mast = leg.mast + (leg.top - leg.mast) * Math.sin(u * Math.PI);
      out.loaded = leg.pick ? u >= .5 : u < .5;
      return leg.from;
    }
    default: {
      place(leg.path, leg.from, out, leg.flip, leg.wheelbase); out.steer = 0; out.odometer = leg.odo;
      if (leg.wheelbase <= .5) out.pitch = 0;
      return leg.from;
    }
  }
}

// ---- schedules: whole trips on the site day ----
export interface SiteTrip {
  /** Start, in seconds into the site day. */
  start: number; plan: SitePlan;
  /** Minimum activity level, and the chance per level (0..4) that the trip runs on a given day. */
  level: number; chance?: readonly number[];
  /** Runs on the lighter, weekend-like days too. */
  quiet?: boolean;
  /** Extra whole-trip condition on the day index and absolute start second. */
  when?: (day: number, startSeconds: number) => boolean;
  salt: number;
}
export interface SiteSchedule {
  trips: readonly SiteTrip[];
  /** Where the actor waits between trips (forklifts), from this level on; otherwise hidden. */
  idle?: { plan: SitePlan; level: number };
  /** Yard slots its set-downs fill until the end of that site day. */
  stageSlots?: number;
}
/** Does this trip run on day `day`? Pure in (trip, day): the whole trip shows or none of it. */
export function siteTripRuns(trip: SiteTrip, day: number): boolean {
  const startSeconds = day * SITE_DAY + trip.start;
  const level = siteLevel(blenderActivityAtSeconds(startSeconds));
  if (level < trip.level) return false;
  if (siteDayQuiet(day) && !trip.quiet) return false;
  if (trip.when && !trip.when(day, startSeconds)) return false;
  return siteHash(day, trip.salt) < (trip.chance?.[level] ?? 1);
}
const _active = { trip: null as unknown as SiteTrip, k: 0 };
/** The trip of `schedule` under way at `seconds` (today's, or one that started up to two days ago:
 * V16's opening pickup is parked through the DoD visit), if any. */
export function activeTrip(schedule: SiteSchedule, seconds: number): { trip: SiteTrip; k: number } | null {
  const day = Math.floor(seconds / SITE_DAY);
  for (let d = day; d >= day - 2; d--) for (const trip of schedule.trips) {
    const k = seconds - d * SITE_DAY - trip.start;
    if (k >= 0 && k < trip.plan.duration && siteTripRuns(trip, d)) { _active.trip = trip; _active.k = k; return _active; }
  }
  return null;
}

/** The date at a number of activity seconds (the inverse of `activitySeconds`, pacing included). */
export const blenderActivityAtSeconds = (seconds: number) => FOUNDRY_PACING.activityAt(seconds);
