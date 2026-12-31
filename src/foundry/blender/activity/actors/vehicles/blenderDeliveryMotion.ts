import { emptyPose,sampleTravel,type TravelPath } from "../../../../operations/playback/activity";
import {
STAGING_SLOTS,
INGOT_SLOTS,
blenderPathHeight,
BLENDER_SEMI_BAY,
TRAILER,
BLENDER_LOADING_PATHS,
BLENDER_STAGING_PATH,
BLENDER_STAGING_PATHS,
BLENDER_INGOT_PATHS,
} from "../../traffic/blenderActivityPaths";
import {
type BlenderActorPose,
type BlenderActor,
legDistance,
place,
TRACTOR_WHEELBASE,
chordAngle,
FORKLIFT_WHEELBASE,
SPEED,
wrapAngle,
} from "../blenderActorMotion";
import { DELIVERY,SEMI_IN,SEMI_OUT,FORK_TRIP,BAG_TRIPS,TRIPS,INGOT_TRIPS } from "./blenderCommuterMotion";

/** Point on a path, extrapolated straight back before its start (a trailer still off-map). */
const _point = emptyPose(), _pathPoint = { x: 0, z: 0 };
/** Reused result object: read it before the next call (no per-frame allocation). */
function pathPoint(path: TravelPath, distance: number): { x: number; z: number } {
  sampleTravel(path, Math.max(0, distance), _point);
  if (distance >= 0) { _pathPoint.x = _point.x; _pathPoint.z = _point.z; return _pathPoint; }
  const [ax, az] = path.points[0], [bx, bz] = path.points[1], length = Math.hypot(bx - ax, bz - az) || 1;
  _pathPoint.x = ax + (ax - bx) / length * -distance; _pathPoint.z = az + (az - bz) / length * -distance;
  return _pathPoint;
}
/** Kingpin on the tractor's own axis (the fifth wheel), trailer axle tracking the centreline:
 * the trailer yaws about the hitch and cuts inside curves like a real articulated rig. */
export function coupleTrailer(path: TravelPath, s: number, out: BlenderActorPose) {
  out.trailer.x = out.x - Math.sin(out.angle) * TRAILER.hitch; out.trailer.z = out.z - Math.cos(out.angle) * TRAILER.hitch;
  const axleAt = s - TRAILER.hitch - TRAILER.axle, axle = pathPoint(path, axleAt);
  const groundAtPin = blenderPathHeight(path, Math.max(0, s - TRAILER.hitch));
  out.trailer.y = groundAtPin + .02 + TRAILER.kingpinHeight;
  out.trailer.angle = Math.atan2(out.trailer.x - axle.x, out.trailer.z - axle.z);
  out.trailer.pitch = -Math.atan2(groundAtPin - blenderPathHeight(path, Math.max(0, axleAt)), TRAILER.axle);
}
export function semi(actor: BlenderActor, seconds: number, out: BlenderActorPose) {
  const d = DELIVERY;
  if (seconds < d.enter || seconds >= d.gone) return;
  let s: number;
  if (seconds < d.atBay) { s = legDistance(BLENDER_SEMI_BAY, SEMI_IN, seconds - d.enter, 4); out.traveling = true; }
  else if (seconds < d.leave) s = BLENDER_SEMI_BAY;
  else { s = BLENDER_SEMI_BAY + legDistance(actor.path.total - BLENDER_SEMI_BAY, SEMI_OUT, seconds - d.leave, 4); out.traveling = true; }
  out.visible = true;
  place(actor.path, s, out, false, TRACTOR_WHEELBASE);
  out.odometer = s;
  coupleTrailer(actor.path, s, out);
  // V17: arrives with three bag stacks on the deck, each gone as the forks lift it; leaves with the
  // ingot pallets, each appearing where the forks set it down.
  deliveryDeck(seconds, out);
  out.loaded = (out.deckBags | out.deckIngots) !== 0;
}
/** Deck stacks the V13 delivery's bags come off (in trip order) and its ingot pallets go onto. */
const DELIVERY_BAG_DECK = [0, 1, 2] as const, DELIVERY_INGOT_DECK = [0, 1] as const;
const ALL_STACKS = 0b111;
function deliveryDeck(seconds: number, out: BlenderActorPose) {
  const begin = DELIVERY.atBay + 3, half = FORK_TRIP / 2;
  let bags = ALL_STACKS, ingots = 0;
  DELIVERY_BAG_DECK.forEach((stack, trip) => { if (seconds >= begin + trip * FORK_TRIP + forkLiftAt(BLENDER_LOADING_PATHS[stack])) bags &= ~(1 << stack); });
  DELIVERY_INGOT_DECK.forEach((stack, k) => { if (seconds >= begin + (BAG_TRIPS + k) * FORK_TRIP + half + forkLiftAt(BLENDER_LOADING_PATHS[stack])) ingots |= 1 << stack; });
  out.deckBags = bags; out.deckIngots = ingots;
}
export const FORK_PIVOT = 1.6;
/** Trailer deck top 1.52 m above ground, as a fraction of the forklift's 3 m lift. */
export const TRAILER_DECK = 1.52 / 3;
const angleOf = (path: TravelPath) => chordAngle(path, 0, FORKLIFT_WHEELBASE);
/** Seconds into a half-trip at which the forks set down / pick up (the lift's midpoint). */
export function forkLiftAt(path: TravelPath) { return FORK_PIVOT + path.total / SPEED.forklift + 1.2 + 2; }
export const LOADING_ANGLES = BLENDER_LOADING_PATHS.map(angleOf), IDLE_ANGLE = angleOf(BLENDER_STAGING_PATH);
/**
 * One half-trip from the aisle: pivot to face the target (rear-wheel steer lets a forklift
 * turn nearly on the spot), drive forks-first, lift or set down, return in reverse gear.
 */
export function forkTrip(path: TravelPath, phase: number, out: BlenderActorPose, carryOut: boolean, fromAngle: number, deck = 0) {
  const drive = path.total / SPEED.forklift + 1.2, toAngle = chordAngle(path, 0, FORKLIFT_WHEELBASE);
  let s = 0;
  if (phase < FORK_PIVOT) {
    place(path, 0, out, false, FORKLIFT_WHEELBASE);
    const k = phase / FORK_PIVOT, e = k * k * (3 - 2 * k);
    out.angle = fromAngle + wrapAngle(toAngle - fromAngle) * e; out.loaded = carryOut; out.mast = carryOut ? .12 : .02; out.traveling = true;
    out.steer = 0; out.odometer = 0; return;
  }
  const k = phase - FORK_PIVOT;
  if (deck > 0) {
    // V17 trailer work: the forks rise to the deck on the way in (a pallet clears the deck edge), meet
    // the deck exactly at the hand-over (the lift's midpoint, when the stack appears or goes) and come
    // back down on the way out. The deck stacks sit at the deck top, so nothing jumps.
    const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
    const above = deck + .04, below = deck - .015, carry = carryOut ? .12 : .02, home = carryOut ? .02 : .12;
    const arrive = carryOut ? above : below, leave = carryOut ? below : above;
    if (k < drive) { s = legDistance(path.total, drive, k, .6); out.traveling = true; out.mast = carry + (arrive - carry) * smooth((s / path.total - .2) / .65); out.loaded = carryOut; }
    else if (k < drive + 4) { s = path.total; const u = (k - drive) / 4; out.mast = u < .5 ? arrive + (deck - arrive) * smooth(u * 2) : deck + (leave - deck) * smooth(u * 2 - 1); out.loaded = carryOut ? u < .5 : u >= .5; }
    else if (k < 2 * drive + 4) { const back = legDistance(path.total, drive, k - drive - 4, .6); s = path.total - back; out.traveling = true; out.mast = leave + (home - leave) * smooth((back / path.total - .15) / .65); out.loaded = !carryOut; }
    else { s = 0; out.mast = home; out.loaded = !carryOut; }
  }
  else if (k < drive) { s = legDistance(path.total, drive, k, .6); out.traveling = true; out.mast = carryOut ? .12 : .02; out.loaded = carryOut; }
  else if (k < drive + 4) {
    // Raise just clear of the ground slot, then set down/pick.
    s = path.total; const lift = (k - drive) / 4, base = carryOut ? .12 : .02, top = .14;
    out.mast = base + (top - base) * Math.sin(lift * Math.PI); out.loaded = carryOut ? lift < .5 : lift >= .5;
  }
  else if (k < 2 * drive + 4) { s = path.total - legDistance(path.total, drive, k - drive - 4, .6); out.traveling = true; out.mast = carryOut ? .02 : .12; out.loaded = !carryOut; }
  else { s = 0; out.mast = carryOut ? .02 : .12; out.loaded = !carryOut; }
  // Facing the target throughout; the return leg is reverse gear.
  place(path, s, out, false, FORKLIFT_WHEELBASE); out.steer = 0;
  out.odometer = s;
}
export function forklift(
  seconds: number,
  out: BlenderActorPose,
  feedLoad: (seconds: number, out: BlenderActorPose) => boolean,
) {
  out.visible = true;
  const d = DELIVERY, begin = d.atBay + 3, half = FORK_TRIP / 2, finish = begin + TRIPS * FORK_TRIP;
  // Slots change exactly when the forks set down / lift at them; before and after the
  // delivery the yard holds what it held (no restocking pops).
  let bags = 0, ingots = INGOT_TRIPS;
  for (let trip = 0; trip < BAG_TRIPS; trip++) if (seconds >= begin + trip * FORK_TRIP + half + forkLiftAt(BLENDER_STAGING_PATHS[trip])) bags++;
  for (let k = 0; k < INGOT_TRIPS; k++) if (seconds >= begin + (BAG_TRIPS + k) * FORK_TRIP + forkLiftAt(BLENDER_INGOT_PATHS[k])) ingots--;
  out.staged = bags; out.stagedIngots = ingots;
  if (seconds >= begin && seconds < finish) {
    const trip = Math.floor((seconds - begin) / FORK_TRIP), within = (seconds - begin) % FORK_TRIP;
    // Every half-trip pivots from the heading the previous one ended on (never a snap).
    if (trip < BAG_TRIPS) {
      out.cargo = "bags";
      // Feed in: pick a stack off the trailer deck, set it down at a bag slot.
      const stack = DELIVERY_BAG_DECK[trip];
      if (within < half) forkTrip(BLENDER_LOADING_PATHS[stack], within, out, false, trip ? STAGING_SLOTS[trip - 1].angle : IDLE_ANGLE, TRAILER_DECK);
      else forkTrip(BLENDER_STAGING_PATHS[trip], within - half, out, true, LOADING_ANGLES[stack]);
    } else {
      out.cargo = "ingots";
      // Product out: pick an ingot pallet, set it on its own place on the trailer deck.
      const k = trip - BAG_TRIPS, stack = DELIVERY_INGOT_DECK[k], previous = k ? LOADING_ANGLES[DELIVERY_INGOT_DECK[k - 1]] : STAGING_SLOTS[BAG_TRIPS - 1].angle;
      if (within < half) forkTrip(BLENDER_INGOT_PATHS[k], within, out, false, previous);
      else forkTrip(BLENDER_LOADING_PATHS[stack], within - half, out, true, INGOT_SLOTS[k].angle, TRAILER_DECK);
    }
    return;
  }
  if (feedLoad(seconds, out)) return;
  place(BLENDER_STAGING_PATH, 0, out, false, FORKLIFT_WHEELBASE); out.steer = 0; out.mast = .02; out.loaded = false;
  if (seconds >= finish && seconds < finish + FORK_PIVOT) {
    const k = (seconds - finish) / FORK_PIVOT, from = LOADING_ANGLES[DELIVERY_INGOT_DECK[INGOT_TRIPS - 1]];
    out.angle = from + wrapAngle(IDLE_ANGLE - from) * k * k * (3 - 2 * k); out.traveling = true;
  }
}
