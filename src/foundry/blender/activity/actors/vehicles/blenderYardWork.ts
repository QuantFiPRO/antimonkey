import type { TravelPath } from "../../../../operations/playback/activity";
import type { GroundPoint } from "../../../../procedural/terrain/layout/layout";
import { expansionLocalToWorld } from "../../../scene/interior/blenderInterior";
import { blenderSiteObstacles } from "../../../world/site/layout/site/blenderSiteData";
import {
surfacePath,
join,
type BlenderActorPose,
SPEED,
FORKLIFT_WHEELBASE,
type YardSlot,
slotOf,
FORK_PIVOT,
LOADER_WHEELBASE,
} from "../../motion/blenderActivityMotion";
import { unitOf,bezier,arc,rounded,type SitePlan,PlanBuilder } from "../../schedule/blenderActivitySchedule";

// ---- the yard as the V15 layout leaves it (derived, so a layout tweak moves the work points too) ----
const yardBags = blenderSiteObstacles().filter(item => /^Storage_BulkBag/.test(item.name) && item.bounds.max[2] > -100 && item.bounds.min[2] < -60 && item.bounds.max[0] > -16 && item.bounds.min[0] < 16);
/** Southern face (largest z) of the bulk bags spanning x0..x1, or `fallback` where there are none. */
function bagFace(x0: number, x1: number, fallback: number): number {
  let edge = -Infinity;
  for (const bag of yardBags) if (bag.bounds.max[0] > x0 && bag.bounds.min[0] < x1 && bag.bounds.max[2] < -60) edge = Math.max(edge, bag.bounds.max[2]);
  return Number.isFinite(edge) ? edge : fallback;
}
/** West face of an obstacle's footprint along the line z (its smallest x there). */
function westFace(name: string, z: number, fallback: number): number {
  const shape = blenderSiteObstacles().find(item => item.name === name)?.footprint;
  if (!shape) return fallback;
  let x = Infinity;
  for (let i = 0; i < shape.length; i++) {
    const [ax, az] = shape[i], [bx, bz] = shape[(i + 1) % shape.length];
    if ((az - z) * (bz - z) <= 0 && az !== bz) x = Math.min(x, ax + (bx - ax) * (z - az) / (bz - az));
  }
  return Number.isFinite(x) ? x : fallback;
}
/** Forks stop 0.3 m short of the face: root 2.3 m (body front) + 0.3 m back from it. */
const FORK_REACH = 2.6;

// ---- walkers between buildings ----
export function walkerTrip(path: TravelPath, dwell: number, speed: number = SPEED.walk): SitePlan {
  return new PlanBuilder().walk(path, 0, path.total, speed).hold(dwell, { work: 1 }).walk(path, path.total, 0, speed).build();
}
/** Central building service door -> through the gap beside the USAC gable -> the bag field aisle. */
export const WALK_BAG_AISLE = surfacePath(rounded([[3.6, -44.6], [4.0, -47], [4.0, -63.5], [3.2, -68.6], [2.8, Math.min(-69.8, bagFace(2.2, 3.4, -79) + 1.1)]], 1.5));
/** Rear (end) store door -> along the internal road -> the feed store door, past the drums. */
export const WALK_STORES = surfacePath(rounded([[-29.4, -65], [-24, -65.4], [-17.5, -69.2], [-10.6, -72.6], [-10.6, -83.4], [-13, -85.2]], 1.5));
/** Upper shed loading platform -> the central building's south side. */
export const WALK_SOUTH = surfacePath(rounded([[15.4, -23.8], [13.5, -31], [6, -34.1], [1.8, -34.4]], 1.5));
/** Just outside the new hall's north-east face (local z -18.25 is that face). */
const HALL_DOOR: GroundPoint = (() => { const [x, , z] = expansionLocalToWorld([0, 0, -19.45]); return [x, z]; })();
/** The hall (from commissioning) -> the red barns. */
export const WALK_HALL_BARNS = surfacePath(rounded([HALL_DOOR, [-80, -6.6], [-72, -13.4]], 1.5));
/** Green west building door -> the yard road along the hall front (2027 on). */
export const WALK_HALL_LANE = surfacePath(rounded([[-38, -18.2], [-36.5, -6], [-43, 1], [-52, 7], [-61, 8], [-68, 4], [-76, -2], [-83, -8.4], HALL_DOOR], 2));

// ---- yard forklifts ----
const FORK_LIFT_TOP = .14, CARRY = .12, EMPTY = .02, HAUL_SPEED = 3.2;
const FORK = { wheelbase: FORKLIFT_WHEELBASE, ramp: .6 } as const;
const LOADED = { ...FORK, mast: CARRY, loaded: true, cargo: "bags" } as const;
/** F1: bag field (yard 2's south face) -> three feed slots in the gap beside the USAC west gable. */
const GAP_AISLE: GroundPoint = [7.4, -65.2];
export const GAP_PICK = surfacePath([GAP_AISLE, [8.6, Math.min(-66.6, bagFace(8, 9.2, -71.9) + FORK_REACH)]]);
export const GAP_DROPS = ([[5.9, -58.6], [7.4, -58.4], [8.9, -58.6]] as GroundPoint[]).map(point => surfacePath([GAP_AISLE, point]));
export const GAP_SLOTS: readonly YardSlot[] = GAP_DROPS.map(slotOf);
export function gapTrip(slot: number): SitePlan {
  const drop = GAP_DROPS[slot];
  return new PlanBuilder().at(GAP_PICK, 0, false, FORKLIFT_WHEELBASE)
    .drive(GAP_PICK, 0, GAP_PICK.total, 1, SPEED.forklift, { ...FORK, mast: EMPTY })
    .lift(true, EMPTY, FORK_LIFT_TOP)
    .drive(GAP_PICK, GAP_PICK.total, 0, -1, SPEED.forklift, LOADED)
    .pivot(drop, 0, false, FORK_PIVOT, LOADED)
    .drive(drop, 0, drop.total, 1, SPEED.forklift, LOADED)
    .lift(false, CARRY, FORK_LIFT_TOP)
    .drive(drop, drop.total, 0, -1, SPEED.forklift, { ...FORK, mast: EMPTY })
    .pivot(GAP_PICK, 0, false, FORK_PIVOT, { mast: EMPTY })
    .build();
}
export const GAP_IDLE = new PlanBuilder().at(GAP_PICK, 0, false, FORKLIFT_WHEELBASE).hold(1, { mast: EMPTY }).build();
/** F2 (from commissioning): bag field (yard 1's south face) -> the new hall, by the internal road and the expansion link. */
const HALL_AISLE: GroundPoint = [-4, -67.2];
export const HALL_PICK = surfacePath([HALL_AISLE, [-4, Math.min(-68.6, bagFace(-4.6, -3.4, -73.8) + FORK_REACH)]]);
// V15.1: midway between the face's columns at local x -19.1 and -12.75 (V15 set down at -20, its
// forks over the column footing there), forks stopping ~0.35 m short of the concrete dado.
const HALL_DROP: GroundPoint = (() => { const [x, , z] = expansionLocalToWorld([-15.9, 0, -21.15]); return [x, z]; })();
const HALL_FACING = (() => { const [x0, , z0] = expansionLocalToWorld([0, 0, 0]), [x1, , z1] = expansionLocalToWorld([0, 0, 1]); return unitOf([x1 - x0, z1 - z0]); })();
export const HALL_HAUL = surfacePath(join(
  rounded([HALL_AISLE, [-6, -67.9], [-17, -67], [-25, -64], [-27.5, -59.2], [-31.5, -55.3], [-46, -54.8], [-55, -52], [-58.2, -45], [-58.2, -37], [-61, -33], [-66, -32.8], [-86, -32.8]], 3),
  bezier([-86, -32.8], [-1, 0], HALL_DROP, HALL_FACING).slice(1),
));
export const hallTrip = new PlanBuilder().at(HALL_PICK, 0, false, FORKLIFT_WHEELBASE)
  .drive(HALL_PICK, 0, HALL_PICK.total, 1, SPEED.forklift, { ...FORK, mast: EMPTY })
  .lift(true, EMPTY, FORK_LIFT_TOP)
  .drive(HALL_PICK, HALL_PICK.total, 0, -1, SPEED.forklift, LOADED)
  .pivot(HALL_HAUL, 0, false, FORK_PIVOT, LOADED)
  .drive(HALL_HAUL, 0, HALL_HAUL.total, 1, HAUL_SPEED, { ...LOADED, ramp: 2 })
  .lift(false, CARRY, FORK_LIFT_TOP)
  .pivot(HALL_HAUL, HALL_HAUL.total, true, 2.4, { mast: EMPTY })
  .drive(HALL_HAUL, HALL_HAUL.total, 0, 1, HAUL_SPEED, { ...FORK, ramp: 2, mast: EMPTY })
  .pivot(HALL_PICK, 0, false, FORK_PIVOT, { mast: EMPTY })
  .build();
export const HALL_IDLE = new PlanBuilder().at(HALL_PICK, 0, false, FORKLIFT_WHEELBASE).hold(1, { mast: EMPTY }).build();

// ---- loader beside the feed store: fill at its west wall, back round, dump by the rear stores ----
/** Bucket 0.9 m short of the store's west wall, clear of its foundation slab (loader body front is 4.07 m ahead of its root). */
export const STORE_FILL: GroundPoint = [westFace("Legacy_Feedstock_StorageShed_Walls", -84, -28.3) - 4.8, -84];
const STORE_TURN_RADIUS = 6;
/** Facing east at the fill point, reversing west while the rear swings north, ending faced south. */
export const STORE_BACK = surfacePath(arc([STORE_FILL[0], STORE_FILL[1] - STORE_TURN_RADIUS], STORE_TURN_RADIUS, 0, -Math.PI / 2));
const STORE_CUSP = STORE_BACK.points[STORE_BACK.points.length - 1];
export const STORE_DUMP = surfacePath(rounded([STORE_CUSP, [STORE_CUSP[0], STORE_CUSP[1] + 4], [STORE_CUSP[0], -76.2]], 1));
const LOADER = { wheelbase: LOADER_WHEELBASE, ramp: 1.2 } as const;
export const storeTrip = new PlanBuilder().at(STORE_BACK, 0, true, LOADER_WHEELBASE)
  .hold(3)
  .drive(STORE_BACK, 0, STORE_BACK.total, -1, 1.6, LOADER).hold(1)
  .drive(STORE_DUMP, 0, STORE_DUMP.total, 1, SPEED.loader, LOADER).hold(3)
  .drive(STORE_DUMP, STORE_DUMP.total, 0, -1, 1.6, LOADER).hold(1)
  .drive(STORE_BACK, STORE_BACK.total, 0, 1, SPEED.loader, LOADER).hold(2)
  .build();
/** Arm and bucket per leg of the loader's cycle: [arm from, arm to, bucket from, bucket to]. */
const STORE_ARMS: readonly (readonly [number, number, number, number])[] = [
  [.05, .05, 0, 1], [.2, .2, 1, 1], [.2, .2, 1, 1], [.2, .9, 1, 1], [.9, .9, 1, 0], [.9, .2, 0, 0], [.2, .1, 0, 0], [.1, .05, 0, 0], [.05, .05, 0, 0],
];
export function storeLoaderArms(k: number, out: BlenderActorPose) {
  const legs = storeTrip.legs;
  let i = 0;
  while (i < legs.length - 1 && k >= legs[i].start + legs[i].duration) i++;
  const u = Math.max(0, Math.min(1, (k - legs[i].start) / legs[i].duration)), row = STORE_ARMS[i];
  out.arm = row[0] + (row[1] - row[0]) * u; out.bucket = row[2] + (row[3] - row[2]) * u;
}
