import { emptyPose,sampleTravel } from "../../../../../operations/playback/activity";
import type { GroundPoint } from "../../../../../procedural/terrain/layout/layout";
import {
approach,
surfacePath,
join,
type BlenderActorPose,
SPEED,
DELIVERY,
COMMUTER,
FORKLIFT_WHEELBASE,
FORK_PIVOT,
FORK_TRIP,
BLENDER_SEMI_PATH,
BLENDER_SEMI_BAY,
TRACTOR_WHEELBASE,
forkLiftAt,
BLENDER_LOADING_PATHS,
BLENDER_STAGING_PATHS,
forkTrip,
LOADING_ANGLES,
IDLE_ANGLE,
STAGING_SLOTS,
TRAILER_DECK,
place,
BLENDER_STAGING_PATH,
wrapAngle,
nearest,
mod,
flat,
road,
} from "../../../../activity/motion/blenderActivityMotion";
import { unitOf,bezier,PlanBuilder,SITE_DAY,type SiteTrip,siteTripRuns,type SiteSchedule,activeTrip } from "../../../../activity/schedule/blenderActivitySchedule";
import { clearOfDelivery } from "../../../../activity/traffic/blenderActivityParking";

// ---- V17: the occasional flatbed load (commissioned years and the forecast) ----
/**
 * A flatbed comes in empty, the yard forklift loads it with the three bulk bags waiting in the
 * staging slots, stack by stack (each one appears on the deck as the forks set it down), and it
 * leaves loaded through J2. The slots are restocked overnight: they read empty from the last pick
 * to the end of that site day. V15 brought the same truck in "with feed" and showed its 22-bag
 * cargo mesh unchanged until it vanished after the second lift, which read as the forklift loading
 * a trailer that never filled (owner, October 2026). Illustrative traffic, not a shipment record.
 */
const FLATBED_STACKS = 3;
const FLATBED_AT_BAY = 3 + FLATBED_STACKS * FORK_TRIP + 3;
const flatbedPlan = new PlanBuilder()
  .drive(BLENDER_SEMI_PATH, 0, BLENDER_SEMI_BAY, 1, SPEED.semi, { wheelbase: TRACTOR_WHEELBASE, ramp: 4 })
  .hold(FLATBED_AT_BAY)
  .drive(BLENDER_SEMI_PATH, BLENDER_SEMI_BAY, BLENDER_SEMI_PATH.total, 1, SPEED.semi, { wheelbase: TRACTOR_WHEELBASE, ramp: 4 })
  .build();
const FLATBED_BAY_START = flatbedPlan.legs[1].start;
/** Site-day second the flatbed sets off (after the previous day's van has gone). */
const FLATBED_START = 34;
/** Trip i picks the bag in staging slot SLOT_ORDER[i] (the last shown slot first, so the slot the forks
 * reach is the one that empties) and sets it on deck stack i (front to rear). */
const FLATBED_SLOT_ORDER = [2, 1, 0] as const;
/** Seconds into the flatbed trip at which deck stack i is set down. */
export const FLATBED_SET_DOWNS: readonly number[] = Array.from({ length: FLATBED_STACKS }, (_, i) => FLATBED_BAY_START + 3 + i * FORK_TRIP + FORK_TRIP / 2 + forkLiftAt(BLENDER_LOADING_PATHS[i]));
const FLATBED_PICKS: readonly number[] = Array.from({ length: FLATBED_STACKS }, (_, i) => FLATBED_BAY_START + 3 + i * FORK_TRIP + forkLiftAt(BLENDER_STAGING_PATHS[FLATBED_SLOT_ORDER[i]]));
/** The flatbed trips (see SITE_SEMI for the whole schedule of the one site semi). */
export const isFlatbed = (trip: SiteTrip) => trip.plan === flatbedPlan;
/** Deck stacks on the flatbed `k` seconds into its trip. */
export const flatbedDeck = (k: number) => FLATBED_SET_DOWNS.reduce((bits, at, i) => (k >= at ? bits | 1 << i : bits), 0);
/** The yard forklift loads each flatbed: staging slot -> its deck stack. Also sets the slots' count. */
export function feedLoad(seconds: number, out: BlenderActorPose): boolean {
  const day = Math.floor(seconds / SITE_DAY);
  // Slots stay empty from the last pick until the end of the site day the trip ends on.
  for (let d = day; d >= day - 2; d--) for (const item of SITE_SEMI.trips) {
    if (!isFlatbed(item)) continue;
    const start = d * SITE_DAY + item.start, end = start + item.plan.duration;
    if (seconds < start || Math.floor(end / SITE_DAY) < day || !siteTripRuns(item, d)) continue;
    const k = seconds - start;
    out.staged = Math.max(0, out.staged - FLATBED_PICKS.filter(at => k >= at).length);
  }
  const active = activeTrip(SITE_SEMI, seconds);
  if (!active || !isFlatbed(active.trip)) return false;
  const begin = seconds - active.k + FLATBED_BAY_START + 3, half = FORK_TRIP / 2, finish = begin + FLATBED_STACKS * FORK_TRIP;
  if (seconds < begin) return false;
  if (seconds < finish) {
    const trip = Math.floor((seconds - begin) / FORK_TRIP), within = (seconds - begin) % FORK_TRIP, slot = FLATBED_SLOT_ORDER[trip];
    out.cargo = "bags";
    if (within < half) forkTrip(BLENDER_STAGING_PATHS[slot], within, out, false, trip ? LOADING_ANGLES[trip - 1] : IDLE_ANGLE);
    else forkTrip(BLENDER_LOADING_PATHS[trip], within - half, out, true, STAGING_SLOTS[slot].angle, TRAILER_DECK);
    return true;
  }
  if (seconds >= finish + FORK_PIVOT) return false;
  place(BLENDER_STAGING_PATH, 0, out, false, FORKLIFT_WHEELBASE); out.steer = 0; out.mast = .02; out.loaded = false;
  const k = (seconds - finish) / FORK_PIVOT, from = LOADING_ANGLES[FLATBED_STACKS - 1];
  out.angle = from + wrapAngle(IDLE_ANGLE - from) * k * k * (3 - 2 * k); out.traveling = true;
  return true;
}

// ---- V17: a closed-van shipment from the new hall ----
/**
 * A dry-van semi (closed box trailer) comes in by the east entrance, runs the through route past the
 * bay and stops on Legacy_West_Service beside the new hall's south corner, waits there while it is
 * loaded out of sight, then leaves by J2 and West_Access. It takes the slots the bay leaves free: the
 * quiet stretch after the May 2026 delivery (August–October 2026, before the November flatbed), and the
 * flatbed's former day-type-1 slot. Illustrative traffic: no dated shipment, customer or quantity.
 */
const VAN_DOCK_POINT: GroundPoint = [-95.2, -43.6];
export const VAN_DOCK = BLENDER_SEMI_PATH.lengths[nearest(BLENDER_SEMI_PATH.points, VAN_DOCK_POINT)];
const VAN_AT_DOCK = 34;
const vanPlan = new PlanBuilder()
  .drive(BLENDER_SEMI_PATH, 0, VAN_DOCK, 1, SPEED.semi, { wheelbase: TRACTOR_WHEELBASE, ramp: 4 })
  .hold(VAN_AT_DOCK)
  .drive(BLENDER_SEMI_PATH, VAN_DOCK, BLENDER_SEMI_PATH.total, 1, SPEED.semi, { wheelbase: TRACTOR_WHEELBASE, ramp: 4 })
  .build();
/**
 * The one site semi's trips (V15 drew it as the feed delivery), on the commuter's 360 s cycle (three
 * site days) and after the illustrated May 2026 delivery. Its east-entrance arrival goes between the
 * staff cars' arrivals and departures (site-day seconds ~10-45 and 74-121), and the bay is never in
 * use while the commuter reverses out past it (day type 2, from second 41.8). One actor, so the trips
 * never overlap (checked below):
 * - day type 0: the closed van, through the bay and on to the hall (from November 2026; spring 2028);
 * - day type 1: the flatbed, loaded at the bay and gone from it before the commuter backs out (2027).
 */
const VAN_START = 30;
export const SITE_SEMI: SiteSchedule = { trips: [
  { start: VAN_START, plan: vanPlan, level: 2, quiet: true, when: (day, seconds) => mod(day, 3) === 0 && seconds > DELIVERY.gone, salt: 71 },
  { start: FLATBED_START, plan: flatbedPlan, level: 2, quiet: true, when: (day, seconds) => mod(day, 3) === 1 && seconds > DELIVERY.gone, salt: 41 },
] };
if (!(SITE_DAY + FLATBED_START >= VAN_START + vanPlan.duration + 1)) throw new Error("The site semi's flatbed trip must start after its van trip has gone");
if (!(FLATBED_START + flatbedPlan.legs[1].start + flatbedPlan.legs[1].duration + 6 < SITE_DAY + COMMUTER.backout - 2 * SITE_DAY)) throw new Error("The flatbed must leave the bay before the commuter reverses out past it");

// ---- V16: the entrance branch in use ----
/**
 * A maintenance pickup comes in through the east entrance first thing on some commissioned-era days,
 * takes the photographed entrance branch between the USAC building and the upper shed to the yard by
 * the baghouse and the white tanks, turns in the open yard south of the branch and drives back out
 * the way it came, ahead of the staff cars. It runs on the site days the feed semi and the V13
 * commuter leave free (day index 2 of their 3-day cycle). Illustrative traffic, not a schedule.
 */
const branch = flat(road("Entrance_Branch").points);                 // J1 -> Legacy_Yard_Lane
const branchStop = nearest(branch, [3.0, -27.8]);
const BRANCH_FORWARD = unitOf([branch[branchStop][0] - branch[branchStop - 1][0], branch[branchStop][1] - branch[branchStop - 1][1]]);
/** In: the east entrance, J1, then the branch as far as the yard by the baghouse. */
export const BRANCH_IN = surfacePath(join(approach, branch.slice(1, branchStop + 1)));
/** Turn: straight back, then the rear swings south into the open yard (radius 5.5 m). */
const turnBack = (() => {
  const [px, pz] = branch[branchStop], back: GroundPoint = [px - BRANCH_FORWARD[0] * 2.5, pz - BRANCH_FORWARD[1] * 2.5];
  const travel = [-BRANCH_FORWARD[0], -BRANCH_FORWARD[1]], right: GroundPoint = [-travel[1], travel[0]], r = 5.5;
  const centre: GroundPoint = [back[0] + right[0] * r, back[1] + right[1] * r], from = Math.atan2(back[0] - centre[0], back[1] - centre[1]);
  return join([branch[branchStop], back], Array.from({ length: 13 }, (_, i) => { const a = from - (Math.PI / 2) * i / 12; return [centre[0] + r * Math.sin(a), centre[1] + r * Math.cos(a)] as GroundPoint; }));
})();
export const BRANCH_TURN = surfacePath(turnBack);
/** Out: forward from the turn, curving right back onto the branch eastbound, then J1 and the approach. */
const rejoin = nearest(branch, [13.7, -35.4]);
export const BRANCH_OUT = (() => {
  const end = turnBack[turnBack.length - 1], cusp = emptyPose();
  sampleTravel(BRANCH_TURN, BRANCH_TURN.total - 2.9, cusp);
  const back = [...branch.slice(0, rejoin + 1)].reverse();
  const toward = unitOf([back[1][0] - back[0][0], back[1][1] - back[0][1]]);
  return surfacePath(join(bezier(end, [cusp.x - end[0], cusp.z - end[1]], back[0], toward, .45), back.slice(1), [...approach].reverse().slice(1)));
})();
const PICKUP_WHEELBASE = 3.55, BRANCH_SPEED = 6.5;
const branchTrip = new PlanBuilder()
  .drive(BRANCH_IN, 0, BRANCH_IN.total, 1, BRANCH_SPEED, { wheelbase: PICKUP_WHEELBASE })
  .hold(6)
  .drive(BRANCH_TURN, 0, BRANCH_TURN.total, -1, SPEED.reverse, { wheelbase: PICKUP_WHEELBASE, ramp: 1.6 })
  .hold(1.2)
  .drive(BRANCH_OUT, 0, BRANCH_OUT.total, 1, BRANCH_SPEED, { wheelbase: PICKUP_WHEELBASE })
  .build();
export const BRANCH_TRIP: SiteTrip = { start: 5, plan: branchTrip, level: 2, chance: [0, 0, .6, .8, .9], salt: 61, when: (day, seconds) => mod(day, 3) === 2 && clearOfDelivery(seconds, branchTrip.duration) };
