import { activitySeconds,emptyPose,sampleTravel } from "../../../operations/playback/activity";
import type { GroundPoint } from "../../../procedural/terrain/layout/layout";
import { FOUNDRY_PACING } from "../../../operations/production/capacity/pacing";
import {
approach,
surfacePath,
join,
CAR_WHEELBASE,
type WorkerOutfit,
type BlenderActor,
type BlenderActorPose,
SPEED,
DELIVERY,
} from "../motion/blenderActivityMotion";
import { unitOf,bezier,arc,rounded,type SitePlan,PlanBuilder,evalPlan } from "../schedule/blenderActivitySchedule";

// ---- staff parking by the process building (east apron; the removed front shed's footprint stays clear) ----
const J1 = approach[approach.length - 1];
const INBOUND = unitOf([J1[0] - approach[approach.length - 2][0], J1[1] - approach[approach.length - 2][1]]);
/**
 * Nose-in bays facing the USAC east gable; slot 0 north, slot 2 south. The photographed service
 * pole P3 (47, -60.5) stands in the gap between slots 0 and 1 (V15 parked a pickup through it):
 * every body, parked or backing straight out, keeps ~1.8 m from it.
 */
export const LOT_SLOTS: readonly GroundPoint[] = [[45.2, -63.6], [45.2, -57.4], [45.2, -46.6]];
/**
 * V16: the photographed entrance branch (site layout `Entrance_Branch`) runs across the apron where
 * V15 put the south bay (z -54.0), so that bay moved across the branch to z -46.6. Bays north of the
 * branch back out with the rear swinging north onto the apron; the south bay swings south, clear of
 * the branch, and drives north across it to J1.
 */
export const LOT_SWING: readonly (1 | -1)[] = LOT_SLOTS.map(([, z]) => (z < -50 ? -1 : 1));
const LOT_REVERSE = 3.6, LOT_RADIUS = 5;
function lotPaths([x, z]: GroundPoint, slot: number) {
  const enter = surfacePath(join(approach, bezier(J1, INBOUND, [x + 5.6, z], [-1, 0]), [[x, z]]));
  // Straight back, then the rear swings north until the car faces south on the apron.
  const back = surfacePath(join([[x, z], [x + LOT_REVERSE, z]], LOT_SWING[slot] < 0
    ? arc([x + LOT_REVERSE, z - LOT_RADIUS], LOT_RADIUS, 0, Math.PI / 2)
    : arc([x + LOT_REVERSE, z + LOT_RADIUS], LOT_RADIUS, Math.PI, Math.PI / 2)));
  // Pull away along the body's heading at the cusp (the chord over the last wheelbase of the arc).
  const end = back.points[back.points.length - 1], cusp = emptyPose();
  sampleTravel(back, back.total - CAR_WHEELBASE, cusp);
  const leave = surfacePath(join(bezier(end, [cusp.x - end[0], cusp.z - end[1]], J1, [-INBOUND[0], -INBOUND[1]], .5), [...approach].reverse()));
  return { enter, back, leave };
}
export const LOT_PATHS = LOT_SLOTS.map((slot, i) => lotPaths(slot, i));
/** The driver's door (left of a car facing west is its south side) to USAC door 0, in front of
 * the parked noses and south-east of the removed front shed's footprint. */
const DOOR_0: GroundPoint = [34.3, -54.1];
export const LOT_WALKS = LOT_SLOTS.map(([x, z], i) => surfacePath(rounded(LOT_SWING[i] < 0
  ? [[x - .4, z + 1.5], [41.9, z + 1.5], [41.0, -56.2], [38.4, -55.6], DOOR_0]
  // The south bay's driver passes the parked nose, crosses the branch and goes round to door 0 (V16).
  : [[x - .4, z + 1.5], [41.6, z + 1.6], [38.0, -50.4], [36.4, -53.0], DOOR_0], 1)));

// =====================================================================================
// V16: the DoD visit, November 2024. On the November 12, 2024 call Gary Evans said that "last week
// for two consecutive days" five members of the U.S. government from three Department of Defense
// divisions visited the Philipsburg and Thompson Falls facilities. The day, the vehicles and what
// happened inside are not on record. This is an illustrative reconstruction placed inside that
// documented week: two black SUVs come in by the east entrance and park in the staff bays, five
// visitors in dark suits are met by a site host at the USAC gable door, go inside for a short while and leave the
// way they came. Playback slows through the week (pacing.ts) so the visit plays at walking pace, and
// the dock names the week, never a day. Nothing here implies an agreement, a contract or an outcome.
// =====================================================================================
const VISIT_SEGMENT = FOUNDRY_PACING.segments.find(segment => segment.eventId === "dod-visit")!;
const VISIT_SPEED = { car: 7.5, reverse: 2.2, walk: 1.25, host: 1.1 } as const;
/**
 * The visitors' vehicles (V17): large black SUVs, the library pickup closed over its bed to the cab roof
 * (blenderActorDress.ts), gloss black with black trim and tinted glass. They keep the V16 visit paths,
 * whose headings follow the car wheelbase chord.
 */
const SUV_WHEELBASE = CAR_WHEELBASE;
export const SUV_PAINT = ["#0e0f11", "#111316"] as const;
/** Where the host meets the visitors, a few steps out from door 0, and the visitors' places in front of the host. */
export const VISIT_HOST_SPOT: GroundPoint = [37.0, -55.5];
const VISIT_SEE_OFF_SPOT: GroundPoint = [36.0, -56.6];
const VISIT_SPOTS: readonly GroundPoint[] = [-60, -30, 0, 30, 60].map(degrees => {
  const a = degrees * Math.PI / 180;
  return [VISIT_HOST_SPOT[0] + 1.9 * Math.cos(a), VISIT_HOST_SPOT[1] + 1.9 * Math.sin(a)] as GroundPoint;
});
/** Door positions of a car parked nose-west in a bay: [front-left, front-right, rear-left, rear-right] (left = south). */
// V17: a step further out than V16 (1.45 m) — the SUV body is the pickup's, 0.1 m wider than the old sedan.
const carDoors = ([x, z]: GroundPoint): GroundPoint[] => [[x - .3, z + 1.6], [x - .3, z - 1.6], [x + .75, z + 1.6], [x + .75, z - 1.6]];
/** Car A (three visitors) takes bay 1, car B (two) the south bay across the branch; bay 0 holds the
 * opening day's blue pickup, parked through the visit (see the visit-day staff trips below). */
const VISIT_CARS = [{ slot: 1, doors: [0, 1, 2] }, { slot: 2, doors: [0, 1] }] as const;
interface VisitGuest { car: number; exit: number; plan: SitePlan; back: number; backPlan: SitePlan }
function buildVisit() {
  const from = activitySeconds(VISIT_SEGMENT.from), to = activitySeconds(VISIT_SEGMENT.to);
  const cars = VISIT_CARS.map(({ slot }, i) => {
    const { enter, back, leave } = LOT_PATHS[slot], start = from + 1 + i * 2.3;
    const arrive = new PlanBuilder().drive(enter, 0, enter.total, 1, VISIT_SPEED.car, { wheelbase: SUV_WHEELBASE });
    return { slot, start, enter, back, leave, parked: start + arrive.duration };
  });
  // Guests leave their doors one after another, walk round the parked noses and gather facing the
  // host. Places go south to north in the order of the doors, so no two walks cross.
  const doors = cars.flatMap((car, c) => VISIT_CARS[c].doors.map((door, k) => ({ car: c, at: carDoors(LOT_SLOTS[car.slot])[door], exit: car.parked + .9 + k * .45 })))
    .sort((a, b) => b.at[1] - a.at[1] || a.at[0] - b.at[0]);
  const spots = [...VISIT_SPOTS].sort((a, b) => b[1] - a[1]);
  const walks = doors.map((door, i) => {
    const target = spots[i], toSpot = surfacePath(rounded([door.at, [41.6, door.at[1]], target], 1)), inside = surfacePath([target, DOOR_0]);
    // Back out of door 0 straight to the car, past the parked noses (no one stops on the way).
    const toCar = surfacePath(rounded([DOOR_0, [41.6, door.at[1]], door.at], 1));
    return { car: door.car, exit: door.exit, toSpot, inside, toCar };
  });
  const gathered = Math.max(...walks.map(walk => walk.exit + walk.toSpot.total / VISIT_SPEED.walk + .6));
  const go = gathered + 1.8;
  // In through door 0 (the host first, then the nearest visitor), a short while inside, then back out.
  const byDoor = walks.map((_, i) => i).sort((a, b) => walks[a].inside.total - walks[b].inside.total);
  const entry = new Map(byDoor.map((i, order) => [i, go + .3 + order * .7 - walks[i].inside.total / VISIT_SPEED.walk + walks[byDoor[0]].inside.total / VISIT_SPEED.walk]));
  const out = Math.max(...walks.map((walk, i) => entry.get(i)! + .6 + walk.inside.total / VISIT_SPEED.walk)) + 2.8;
  const guests: VisitGuest[] = walks.map((walk, i) => {
    const plan = new PlanBuilder().walk(walk.toSpot, 0, walk.toSpot.total, VISIT_SPEED.walk)
      .hold(Math.max(.1, entry.get(i)! - walk.exit - walk.toSpot.total / VISIT_SPEED.walk - .6))
      .pivot(walk.inside, 0, false, .6)
      .walk(walk.inside, 0, walk.inside.total, VISIT_SPEED.walk).build();
    const backPlan = new PlanBuilder().walk(walk.toCar, 0, walk.toCar.total, VISIT_SPEED.walk).build();
    // Out one at a time, once the host has stepped clear of the door.
    return { car: walk.car, exit: walk.exit, plan, back: out + 1.5 + byDoor.indexOf(i) * .72, backPlan };
  });
  const boarded = cars.map((_, c) => Math.max(...guests.filter(guest => guest.car === c).map(guest => guest.back + guest.backPlan.duration)));
  // Car A (bay 1, rear swinging north) leaves first; car B swings south out of the south bay and
  // crosses the branch to J1 once A has cleared the apron.
  const depart: number[] = [];
  depart[0] = boarded[0] + .8;
  depart[1] = Math.max(boarded[1] + .8, depart[0] + 3.8);
  const plans = cars.map((car, c) => new PlanBuilder()
    .drive(car.enter, 0, car.enter.total, 1, VISIT_SPEED.car, { wheelbase: SUV_WHEELBASE })
    .hold(depart[c] - car.parked)
    .drive(car.back, 0, car.back.total, -1, VISIT_SPEED.reverse, { wheelbase: SUV_WHEELBASE, ramp: 1.6 })
    .hold(.6)
    .drive(car.leave, 0, car.leave.total, 1, VISIT_SPEED.car, { wheelbase: SUV_WHEELBASE }).build());
  const host = surfacePath([DOOR_0, VISIT_HOST_SPOT]), aside = surfacePath([DOOR_0, VISIT_SEE_OFF_SPOT]);
  const hostIn = new PlanBuilder().walk(host, 0, host.total, VISIT_SPEED.host).hold(Math.max(.1, go - 2.4 - (cars[0].parked - 1.5) - host.total / VISIT_SPEED.host))
    .pivot(host, host.total, true, .6).walk(host, host.total, 0, VISIT_SPEED.host).build();
  // Seeing them off, the host stands aside of the visitors' walks back to the cars.
  const seeOff = Math.max(...depart) + 2;
  const hostOut = new PlanBuilder().walk(aside, 0, aside.total, VISIT_SPEED.host).hold(Math.max(.1, seeOff - out - aside.total / VISIT_SPEED.host))
    .pivot(aside, aside.total, true, .6).walk(aside, aside.total, 0, VISIT_SPEED.host).build();
  const end = Math.max(...cars.map((car, c) => car.start + plans[c].duration), out + hostOut.duration);
  return { from, to, end, cars: cars.map((car, c) => ({ start: car.start, plan: plans[c], slot: car.slot })), guests,
    host: [{ start: cars[0].parked - 1.5, plan: hostIn }, { start: out, plan: hostOut }] };
}
/** The illustrated visit, in activity seconds: `from`/`to` bound the documented week, `end` is when the last car has gone. */
export const VISIT = buildVisit();
if (!(VISIT.end <= VISIT.to - 1)) throw new Error(`The illustrated DoD visit (${(VISIT.end - VISIT.from).toFixed(1)} s) must finish inside its documented week (${(VISIT.to - VISIT.from).toFixed(1)} s)`);
/**
 * Visitors' clothing (V17, owner direction 2026-10-14, reversing V16's muted jackets and visitor hard
 * hats): dark suits, white shirts, dark ties, bare heads. Black and charcoal with slight variation so
 * the five read as individuals; no hard hat and no hi-vis (the site host keeps the PPE).
 */
const GUEST_OUTFITS: readonly WorkerOutfit[] = [
  { jacket: "#15171a", trousers: "#15171a", shirt: "#ecebe6", hat: "#1d1813", shoes: "#0e0e0f", tie: "#111317" },
  { jacket: "#1f2226", trousers: "#1c1f23", shirt: "#e9e9e5", hat: "#2c2119", shoes: "#0e0e0f", tie: "#1b2232" },
  { jacket: "#18191c", trousers: "#18191c", shirt: "#eeede8", hat: "#15120f", shoes: "#0e0e0f", tie: "#121214" },
  { jacket: "#24272c", trousers: "#202328", shirt: "#e6e8e8", hat: "#3a2b1f", shoes: "#0e0e0f", tie: "#16181d" },
  { jacket: "#131416", trousers: "#131416", shirt: "#ecebe6", hat: "#241c16", shoes: "#0e0e0f", tie: "#2a1c20" },
];
export function visitPose(actor: BlenderActor, seconds: number, out: BlenderActorPose) {
  if (seconds < VISIT.from || seconds > VISIT.end) return;
  const index = Number(actor.id.slice(actor.id.lastIndexOf("-") + 1)) - 1;
  const run = (start: number, plan: SitePlan) => { const k = seconds - start; if (k < 0 || k >= plan.duration) return false; evalPlan(plan, k, out); return true; };
  if (actor.rig === "suv") { const car = VISIT.cars[index]; run(car.start, car.plan); return; }
  if (actor.id.startsWith("v16-visit-host")) { for (const leg of VISIT.host) if (run(leg.start, leg.plan)) return; return; }
  const guest = VISIT.guests[index];
  if (!run(guest.exit, guest.plan)) run(guest.back, guest.backPlan);
}
export const V16_ACTORS: readonly BlenderActor[] = [
  ...VISIT.cars.map((car, i): BlenderActor => ({ id: `v16-visit-car-${i + 1}`, rig: "suv", kind: "car", path: LOT_PATHS[car.slot].enter, role: "visit", paint: SUV_PAINT[i % SUV_PAINT.length] })),
  ...VISIT.guests.map((_, i): BlenderActor => ({ id: `v16-visit-guest-${i + 1}`, rig: "worker", kind: "worker", path: LOT_WALKS[0], role: "visit", outfit: GUEST_OUTFITS[i] })),
  { id: "v16-visit-host-1", rig: "worker", kind: "worker", path: LOT_WALKS[1], role: "visit" },
];

export function lotTrip(slot: number, arrive: number, depart: number) {
  const { enter, back, leave } = LOT_PATHS[slot];
  const car = new PlanBuilder().drive(enter, 0, enter.total, 1, SPEED.car, { wheelbase: CAR_WHEELBASE });
  const parked = arrive + car.duration;
  car.hold(depart - parked)
    .drive(back, 0, back.total, -1, SPEED.reverse, { wheelbase: CAR_WHEELBASE, ramp: 1.6 })
    .hold(1.2)
    .drive(leave, 0, leave.total, 1, SPEED.car, { wheelbase: CAR_WHEELBASE });
  const walk = LOT_WALKS[slot], walkTime = walk.total / SPEED.walk;
  return {
    car: car.build(), arrive,
    out: parked + 3, back: depart - walkTime - 4,
    toDoor: new PlanBuilder().walk(walk, 0, walk.total).build(), toCar: new PlanBuilder().walk(walk, walk.total, 0).build(),
  };
}
// Departures run south to north, so the side a reversing car's nose swings toward is already empty; the
// south bay leaves at 74 s so its driver sets off from the door just after the north bay's driver arrives.
export const LOT_TRIPS = [lotTrip(1, 10, 84), lotTrip(2, 16, 74), lotTrip(0, 24, 96)] as const;
/*
 * V16 opening life. The timeline opens on site-day second 49 (pacing.ts OPENING_SITE_SECOND) of a
 * pre-expansion day, already busy without a scripted intro: a blue pickup is driving in from the east
 * entrance, the red pickup's driver is walking back to it (it leaves seconds later), a worker is
 * crossing from the upper shed to the central building, another stands at the bag aisle and the yard
 * forklift starts a bag move. The walker and forklift trips run on every pre-expansion working day;
 * the pickups follow the visit-day schedule below. The 2025–2028 site day is unchanged.
 */
/** Car a comes every day (the one car on lighter days); b from construction; c from commissioning, mostly 2027 on. */
export const LOT_GATES = [
  { level: 0, chance: [1, 1, 1, 1, 1], quiet: true },
  { level: 1, chance: [0, .8, .9, 1, 1], quiet: false },
  { level: 2, chance: [0, 0, .5, .85, 1], quiet: false },
] as const;
/** A commuter never shares the east entrance with the illustrated May 2026 delivery arriving. */
export const clearOfDelivery = (start: number, duration: number) => start + duration < DELIVERY.enter - 4 || start > DELIVERY.atBay + 2;
/** No staff car moves through J1 or parks in a bay while the illustrated DoD visit is on site (V16). */
export const clearOfVisit = (start: number, duration: number) => start + duration < VISIT.from - 3 || start > VISIT.end + 3;
