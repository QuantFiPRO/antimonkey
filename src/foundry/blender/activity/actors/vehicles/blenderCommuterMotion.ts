import { activitySeconds } from "../../../../operations/playback/activity";
import { CONSTRUCTION_COMPLETE_AT } from "../../../../operations/construction/construction";
import { REPORTED_THROUGH } from "../../../../../shared/data/foundryLedger";
import { expansionLocalToWorld } from "../../../scene/interior/blenderInterior";
import {
BLENDER_CAR_PATH,
BLENDER_WORKER_PATH,
BLENDER_SEMI_PATH,
BLENDER_CAR_BACKOUT,
BLENDER_CAR_EXIT,
BLENDER_SEMI_BAY,
mod,
BLENDER_EXCAVATOR_SPOT,
blenderGroundHeight,
BLENDER_SLAB_TOP,
} from "../../traffic/blenderActivityPaths";
import {
legTime,
SPEED,
BLENDER_TRAFFIC_CYCLE,
type BlenderActorPose,
place,
CAR_WHEELBASE,
legDistance,
type BlenderActor,
walkLeg,
LOADER_WHEELBASE,
} from "../blenderActorMotion";

// ---- commuter timeline (cycle seconds) ----
const CAR_IN = legTime(BLENDER_CAR_PATH.total, SPEED.car);
const CAR_BACK = legTime(BLENDER_CAR_BACKOUT.total, SPEED.reverse, 1.6);
const CAR_OUT = legTime(BLENDER_CAR_EXIT.total, SPEED.car);
const WALK = BLENDER_WORKER_PATH.total / SPEED.walk;
// ---- the delivery: absolute activity seconds (not the commuter cycle) ----
export const SEMI_IN = legTime(BLENDER_SEMI_BAY, SPEED.semi, 4);
export const SEMI_OUT = legTime(BLENDER_SEMI_PATH.total - BLENDER_SEMI_BAY, SPEED.semi, 4);
export const FORK_TRIP = 28, BAG_TRIPS = 3, INGOT_TRIPS = 2, TRIPS = BAG_TRIPS + INGOT_TRIPS;
const DELIVERY_LEAVE = activitySeconds(CONSTRUCTION_COMPLETE_AT) + 1.5;
const DELIVERY_AT_BAY = DELIVERY_LEAVE - (3 + TRIPS * FORK_TRIP + 3);
/** Arrives from the east (open in every phase), unloads three feed bags, loads two ingot
 * pallets, and leaves west just after the crane stops blocking J2 (the May 14, 2026 boundary). */
export const DELIVERY = { enter: DELIVERY_AT_BAY - SEMI_IN, atBay: DELIVERY_AT_BAY, leave: DELIVERY_LEAVE, gone: DELIVERY_LEAVE + SEMI_OUT, trips: TRIPS } as const;
if (!(DELIVERY.gone < activitySeconds(REPORTED_THROUGH))) throw new Error("The illustrated delivery must finish before the last reported day");
// The commuter leaves once the departing semi's trailer has cleared the loading spur's mouth.
const COMMUTER_WALK_BACK = mod(DELIVERY_LEAVE, BLENDER_TRAFFIC_CYCLE) - 14;
export const COMMUTER = { arrive: 4, parked: 4 + CAR_IN, walkOut: 4 + CAR_IN + 4, walkBack: COMMUTER_WALK_BACK, backout: COMMUTER_WALK_BACK + WALK + 5 } as const;
const CAR_GONE = COMMUTER.backout + CAR_BACK + 1.2 + CAR_OUT;
if (!(CAR_GONE < BLENDER_TRAFFIC_CYCLE + COMMUTER.arrive - 2)) throw new Error("Commuter cycle overlaps its next arrival");

/**
 * V16: a cycle whose departure would drive through J1 while the illustrated DoD visit is on site
 * waits until the visitors have gone (walk back and back-out shift together). Pure in the cycle.
 */
export const COMMUTER_VISIT_WAIT = 6;
export function commuterDelay(cycleStart: number, visit: { from: number; end: number }): number {
  const leave = cycleStart + COMMUTER.backout, gone = cycleStart + CAR_GONE;
  // It leaves once the visitors are clear of J1 and the approach.
  return gone < visit.from - 3 || leave > visit.end + COMMUTER_VISIT_WAIT ? 0 : visit.end + COMMUTER_VISIT_WAIT - leave;
}
export function commuter(t: number, out: BlenderActorPose, delay = 0) {
  if (delay) {
    if (t >= COMMUTER.backout && t < COMMUTER.backout + delay) { place(BLENDER_CAR_PATH, BLENDER_CAR_PATH.total, out, false, CAR_WHEELBASE); out.visible = true; out.odometer = BLENDER_CAR_PATH.total; out.steer = 0; return; }
    if (t >= COMMUTER.backout + delay) t -= delay;
  }
  if (t < COMMUTER.arrive || t >= CAR_GONE) return;
  out.visible = true;
  if (t < COMMUTER.parked) {
    const s = legDistance(BLENDER_CAR_PATH.total, CAR_IN, t - COMMUTER.arrive);
    place(BLENDER_CAR_PATH, s, out, false, CAR_WHEELBASE); out.odometer = s; out.traveling = true; return;
  }
  if (t < COMMUTER.backout) { place(BLENDER_CAR_PATH, BLENDER_CAR_PATH.total, out, false, CAR_WHEELBASE); out.odometer = BLENDER_CAR_PATH.total; out.steer = 0; return; }
  const backEnd = COMMUTER.backout + CAR_BACK;
  if (t < backEnd) {
    const s = legDistance(BLENDER_CAR_BACKOUT.total, CAR_BACK, t - COMMUTER.backout, 1.6);
    // Reverse gear: moving along the back-out path while facing back toward the spur's end.
    // Relative to the body, the turn centre swaps sides, so the steer angle flips too.
    place(BLENDER_CAR_BACKOUT, s, out, true, CAR_WHEELBASE);
    out.odometer = BLENDER_CAR_PATH.total - s; out.traveling = true; out.steer = -out.steer; return;
  }
  if (t < backEnd + 1.2) { place(BLENDER_CAR_EXIT, 0, out, false, CAR_WHEELBASE); out.odometer = BLENDER_CAR_PATH.total - BLENDER_CAR_BACKOUT.total; out.steer = 0; return; }
  const s = legDistance(BLENDER_CAR_EXIT.total, CAR_OUT, t - backEnd - 1.2);
  place(BLENDER_CAR_EXIT, s, out, false, CAR_WHEELBASE); out.odometer = BLENDER_CAR_PATH.total - BLENDER_CAR_BACKOUT.total + s; out.traveling = true;
}

export function employee(actor: BlenderActor, t: number, out: BlenderActorPose, delay = 0) {
  const outbound = t >= COMMUTER.walkOut && t <= COMMUTER.walkOut + WALK, inbound = t >= COMMUTER.walkBack + delay && t <= COMMUTER.walkBack + delay + WALK;
  if (!outbound && !inbound) return;
  const walked = walkLeg(actor.path.total, WALK, outbound ? t - COMMUTER.walkOut : t - COMMUTER.walkBack - delay, out);
  const s = outbound ? walked : actor.path.total - walked;
  place(actor.path, s, out, inbound, .5); out.pitch = 0; out.steer = 0;
  out.visible = true; out.traveling = true; out.walk = walked / .78 * Math.PI;
}

/**
 * Smooth periodic curve through keyframes [phase 0..1, value]: monotone cubic Hermite, so a
 * machine eases into and out of every pose without overshooting it, and the cycle joins up
 * with no jump (V13's piecewise lines popped the boom and stick twice per cycle).
 */
export function cycleCurve(keys: readonly (readonly [number, number])[], phase: number): number {
  const n = keys.length, k = mod(phase, 1);
  // Key j of the endless cycle: phase shifted by whole turns, so the last key runs into the first.
  const key = (j: number): [number, number] => { const m = mod(j, n); return [keys[m][0] + Math.floor(j / n), keys[m][1]]; };
  let i = -1;
  for (let j = 0; j < n; j++) if (keys[j][0] <= k) i = j;
  const p0 = key(i - 1), p1 = key(i), p2 = key(i + 1), p3 = key(i + 2);
  const slope = (a: [number, number], b: [number, number]) => (b[1] - a[1]) / Math.max(1e-6, b[0] - a[0]);
  const s0 = slope(p0, p1), s1 = slope(p1, p2), s2 = slope(p2, p3);
  // Flat at a turning point, the harmonic mean elsewhere: no overshoot (Fritsch-Carlson).
  const tangent = (a: number, b: number) => (a * b <= 0 ? 0 : 2 * a * b / (a + b));
  const m1 = tangent(s0, s1), m2 = tangent(s1, s2), h = p2[0] - p1[0], u = Math.min(1, Math.max(0, (k - p1[0]) / h));
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * h * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * h * m2;
}
/** A 16 s dig cycle: reach toward the pad, curl and lift, swing 75°, dump, swing back. */
export const EXCAVATOR_CYCLE = {
  boom: [[0, .25], [.14, .58], [.26, .62], [.38, .24], [.55, .34], [.7, .34], [.88, .27]],
  stick: [[0, .7], [.14, .9], [.26, .5], [.38, .6], [.55, .72], [.7, .8], [.88, .72]],
  bucket: [[0, .22], [.14, .2], [.26, .9], [.38, .95], [.55, .95], [.64, .1], [.76, .12], [.9, .2]],
  swing: [[0, 0], [.36, 0], [.52, 1.3], [.7, 1.3], [.86, 0]],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;
export function excavator(t: number, out: BlenderActorPose, reduced: boolean) {
  out.visible = true;
  const [x, z] = BLENDER_EXCAVATOR_SPOT;
  out.x = x; out.z = z; out.y = blenderGroundHeight(x, z); out.pitch = 0;
  const [cx, , cz] = expansionLocalToWorld([0, 0, 0]);
  out.angle = Math.atan2(cx - x, cz - z);
  const k = reduced ? .1 : mod(t, 16) / 16;
  out.swing = cycleCurve(EXCAVATOR_CYCLE.swing, k);
  out.boom = cycleCurve(EXCAVATOR_CYCLE.boom, k);
  out.stick = cycleCurve(EXCAVATOR_CYCLE.stick, k);
  out.bucket = cycleCurve(EXCAVATOR_CYCLE.bucket, k);
  out.work = k < .36 ? 1 : 0;
}
export function loader(actor: BlenderActor, t: number, out: BlenderActorPose, reduced: boolean) {
  out.visible = true;
  // Classic V-cycle: fill at the pile, reverse, carry forward to the dump point, raise, back off.
  const period = 26, k = reduced ? 3 : mod(t, period), total = actor.path.total;
  const fillDrive = legTime(total * .35, SPEED.loader, 1.2), carry = legTime(total * .65, SPEED.loader, 1.2);
  let s: number, reverse = false;
  if (k < 3) { s = 0; out.arm = .05; out.bucket = k / 3; }
  else if (k < 3 + fillDrive) { s = legDistance(total * .35, fillDrive, k - 3, 1.2); out.arm = .2; out.bucket = 1; reverse = false; out.traveling = true; }
  else if (k < 3 + fillDrive + carry) { s = total * .35 + legDistance(total * .65, carry, k - 3 - fillDrive, 1.2); out.arm = .2 + .7 * Math.min(1, (k - 3 - fillDrive) / carry); out.bucket = 1; out.traveling = true; }
  else if (k < 3 + fillDrive + carry + 3) { s = total; out.arm = .9; out.bucket = 1 - (k - 3 - fillDrive - carry) / 3; }
  else { const back = (k - 6 - fillDrive - carry) / (period - 6 - fillDrive - carry); s = total * (1 - legDistance(1, 1, Math.min(1, back), .3)); out.arm = .9 - .85 * Math.min(1, back * 1.5); out.bucket = 0; out.traveling = back < 1; }
  place(actor.path, s, out, reverse, LOADER_WHEELBASE); out.odometer = s;
}
export function crew(actor: BlenderActor, t: number, index: number, out: BlenderActorPose, reduced: boolean) {
  out.visible = true;
  const period = actor.path.total / SPEED.walk * 2 + 30, k = reduced ? 0 : mod(t + index * 37, period);
  const walk = actor.path.total / SPEED.walk;
  let s: number, back = false, walked = 0;
  if (k < walk) s = walked = walkLeg(actor.path.total, walk, k, out);
  else if (k < walk + 15) { s = actor.path.total; out.work = 1; }
  else if (k < 2 * walk + 15) { walked = walkLeg(actor.path.total, walk, k - walk - 15, out); s = actor.path.total - walked; back = true; }
  else { s = 0; out.work = 1; }
  place(actor.path, s, out, back, .5); out.pitch = 0; out.steer = 0;
  out.y = Math.max(out.y, BLENDER_SLAB_TOP + .02);
  out.traveling = out.work === 0; out.walk = out.traveling ? walked / .78 * Math.PI : 0;
}
