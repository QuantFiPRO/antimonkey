import { emptyPose, sampleTravel, travelPath, type TravelPath } from "../../../operations/playback/activity";
import type { GroundPoint } from "../../../procedural/terrain/layout/layout";
import { type BlenderPoint, expansionLocalToWorld } from "../../scene/interior/blenderInterior";
import { siteRoads } from "../../world/site/layout/blenderLayout";
import { siteGroundHeight } from "../../world/site/roads/blenderRoadSurface";

/**
 * V13 deterministic site activity. Every pose is a pure function of the one historical
 * playback clock (activity seconds, as before), so a direct seek reconstructs exactly what
 * playback shows. Vehicles follow the exported V11 road centrelines, accelerate and brake,
 * reverse where a driver would reverse (no 180° flips), and enter/leave at the road ends.
 *
 * Road facts that shape the choreography (manifest road graph):
 * - Junction J1 (65,-55): Front_Approach (east site entrance), Rear_Service, East_Access.
 * - Junction J2 (-97,-36): Legacy_West_Service, West_Access (south-west site entrance).
 * - Rear_Service + Legacy_West_Service + West_Access is the only through route. From
 *   May 2025 until the May 14, 2026 boundary the observed construction crane stands on J2
 *   and staged conduit lies across West_Access. The east entrance is open throughout, so the
 *   one illustrated delivery arrives from the east in the late construction era, is
 *   unloaded and loaded at the bay, and leaves west only once J2 is clear, before the last
 *   reported day. It is an illustration, not a delivery frequency.
 * Counts are illustrative examples; nothing here is staffing, shipment or production data.
 */
export interface BlenderRoad { name: string; width: number; points: readonly BlenderPoint[] }
/** V15 road graph: the manifest roads with the loop road (`Rear_Service`) along the pad edge
 * where the front aerial places it, plus the internal yard lanes (blenderLayout.ts). */
export const BLENDER_ROADS = siteRoads() as unknown as readonly BlenderRoad[];
export const road = (name: string) => {
  const value = BLENDER_ROADS.find(candidate => candidate.name === name);
  if (!value) throw new Error(`V13 asset contract is missing road ${name}`);
  return value;
};
export const flat = (points: readonly BlenderPoint[]): GroundPoint[] => points.map(([x, , z]) => [x, z]);
export const join = (...paths: readonly (readonly GroundPoint[])[]) => paths.flat().filter((point, i, all) => !i || Math.hypot(point[0] - all[i - 1][0], point[1] - all[i - 1][1]) > .01);
export const nearest = (points: readonly GroundPoint[], [x, z]: GroundPoint) => points.reduce((best, point, i) => Math.hypot(point[0] - x, point[1] - z) < Math.hypot(points[best][0] - x, points[best][1] - z) ? i : best, 0);
export const mod = (value: number, divisor: number) => ((value % divisor) + divisor) % divisor;

/**
 * The ground under an actor: the drawn lane ribbon on a V15 lane, the graded ground beside it and
 * the exported ground elsewhere (V15.1 `siteGroundHeight`, shared with the ribbons and terrain).
 */
export const blenderGroundHeight = (x: number, z: number): number => siteGroundHeight(x, z);
// Exact road heights (exported roads, and the V15 lanes' drawn surfaces) take precedence.
const ROAD_HEIGHTS = new Map<string, number>();
for (const item of BLENDER_ROADS) for (const [x, y, z] of item.points) {
  const key = `${x}:${z}`;
  ROAD_HEIGHTS.set(key, Math.max(ROAD_HEIGHTS.get(key) ?? -Infinity, y));
}
export const BLENDER_PATH_HEIGHTS = new Map<TravelPath, number[]>();
export function surfacePath(points: readonly GroundPoint[]): TravelPath {
  const path = travelPath(points);
  BLENDER_PATH_HEIGHTS.set(path, path.points.map(([x, z]) => ROAD_HEIGHTS.get(`${x}:${z}`) ?? blenderGroundHeight(x, z)));
  return path;
}
export function blenderPathHeight(path: TravelPath, distance: number): number {
  const heights = BLENDER_PATH_HEIGHTS.get(path)!;
  const d = Math.max(0, Math.min(path.total, distance));
  let i = 1;
  while (i < path.lengths.length - 1 && path.lengths[i] < d) i++;
  const fraction = (d - path.lengths[i - 1]) / (path.lengths[i] - path.lengths[i - 1] || 1);
  return heights[i - 1] + (heights[i] - heights[i - 1]) * fraction;
}

// ---- road network ----
export const approach = flat(road("Front_Approach").points);            // east entrance -> J1
const towards = (points: GroundPoint[], [x, z]: GroundPoint) => Math.hypot(points[0][0] - x, points[0][1] - z) < Math.hypot(points[points.length - 1][0] - x, points[points.length - 1][1] - z) ? [...points].reverse() : points;
const rear = towards(flat(road("Rear_Service").points), approach[approach.length - 1]); // west end -> J1
const rearWestbound = [...rear].reverse();                       // J1 -> west end
const westService = flat(road("Legacy_West_Service").points);    // J2 -> Rear_Service west end
const westAccess = flat(road("West_Access").points);             // SW entrance -> J2
const spur = flat(road("Storage_Loading_Spur").points);          // Rear_Service -> parking
const spurJunction = nearest(rearWestbound, spur[0]);
/** The spur's mouth curves west, so a westbound arrival would hairpin back into it. A driver
 * from the east swings across the junction apron straight into the spur's south run instead. */
const turnIn = nearest(rearWestbound, [34.1, -78.8]);
export const BLENDER_CAR_TURN: GroundPoint[] = [[32.6, -79.1], [31.3, -78.9], [30.2, -78.25], [29.45, -77.2], [29.08, -75.9]];
const spurSouth = spur.filter(([, z]) => z > -75.2);
/** Commuter: east entrance, west along Rear_Service, nose-in at the end of the loading spur. */
export const BLENDER_CAR_PATH = surfacePath(join(approach, rearWestbound.slice(0, turnIn + 1), BLENDER_CAR_TURN, spurSouth));
export const BLENDER_PARKING: GroundPoint = spur[spur.length - 1];
/**
 * Reverse out of the spur onto Rear_Service (rear swinging west), then drive east to leave.
 * The back-out stops once the body is straight on the loop road, BACKOUT_ROAD metres past the
 * spur mouth, measured along the road. V13 counted seven road vertices instead; the V15 loop road
 * (`Rear_Service` lane, vertices ~2 m apart) turned that into ~15 m of reversing along the outer
 * road, which read as the slate-blue commuter driving backwards round the loop (the owner saw it in the
 * June–July 2026 cycle; it repeats every 360 s). `foundryV17.test.ts` bounds every reversing run.
 */
export const BACKOUT_ROAD = 3.5;
const backoutEnd = (() => {
  let run = 0, i = spurJunction;
  while (i < rearWestbound.length - 1 && run < BACKOUT_ROAD) { run += Math.hypot(rearWestbound[i + 1][0] - rearWestbound[i][0], rearWestbound[i + 1][1] - rearWestbound[i][1]); i++; }
  return i;
})();
export const BLENDER_CAR_BACKOUT = surfacePath(join([...spur].reverse(), rearWestbound.slice(spurJunction, backoutEnd + 1)));
export const BLENDER_CAR_EXIT = surfacePath(join([...rearWestbound.slice(0, backoutEnd + 1)].reverse(), [...approach].reverse()));
/** Delivery semi: through route east -> loading bay -> Legacy_West_Service -> West_Access. */
/**
 * Tangent arc of radius `radius` joining the end of `into` (a polyline ending at a junction)
 * to the start of `out` (beginning at the same junction). J2 is an acute junction: the west
 * exit turns 110° from Legacy_West_Service onto West_Access, and following both centrelines
 * jackknifes a 21 m rig. A 13 m arc across the junction apron keeps the trailer articulation
 * physical (the trailer axle tracks 12.3 m behind the kingpin).
 */
export function filletJunction(into: readonly GroundPoint[], out: readonly GroundPoint[], radius: number): GroundPoint[] {
  const corner = out[0];
  const back = (points: readonly GroundPoint[], distance: number): GroundPoint => {
    let left = distance;
    for (let i = points.length - 1; i > 0; i--) {
      const [ax, az] = points[i], [bx, bz] = points[i - 1], step = Math.hypot(bx - ax, bz - az);
      if (step >= left) return [ax + (bx - ax) * left / step, az + (bz - az) * left / step];
      left -= step;
    }
    return points[0];
  };
  const ahead = (points: readonly GroundPoint[], distance: number) => back([...points].reverse(), distance);
  const da = (() => { const p = back(into, 6); const l = Math.hypot(corner[0] - p[0], corner[1] - p[1]); return [(corner[0] - p[0]) / l, (corner[1] - p[1]) / l]; })();
  const db = (() => { const p = ahead(out, 6); const l = Math.hypot(p[0] - corner[0], p[1] - corner[1]); return [(p[0] - corner[0]) / l, (p[1] - corner[1]) / l]; })();
  const turn = Math.acos(Math.max(-1, Math.min(1, da[0] * db[0] + da[1] * db[1])));
  const tangent = radius * Math.tan(turn / 2);
  const start = back(into, tangent), end = ahead(out, tangent);
  // Roads curve away from the junction, so join the two tangent points with a cubic Bézier
  // whose end tangents follow each road there (exact endpoints, continuous heading).
  const unit = (from: GroundPoint, to: GroundPoint) => { const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1; return [(to[0] - from[0]) / l, (to[1] - from[1]) / l]; };
  const ts = unit(back(into, tangent + 3), start), te = unit(end, ahead(out, tangent + 3));
  const k = Math.hypot(end[0] - start[0], end[1] - start[1]) * .42;
  const c1: GroundPoint = [start[0] + ts[0] * k, start[1] + ts[1] * k], c2: GroundPoint = [end[0] - te[0] * k, end[1] - te[1] * k];
  const steps = Math.max(6, Math.ceil(radius * turn / 1.4));
  const arc: GroundPoint[] = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, u = 1 - t;
    return [u * u * u * start[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * end[0], u * u * u * start[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * end[1]];
  });
  // Keep each side up to the tangent points, then the arc.
  const keepInto: GroundPoint[] = [], total = (points: readonly GroundPoint[]) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
  let run = 0;
  const intoLength = total(into);
  for (let i = 0; i < into.length; i++) { if (i) run += Math.hypot(into[i][0] - into[i - 1][0], into[i][1] - into[i - 1][1]); if (run < intoLength - tangent) keepInto.push(into[i]); }
  run = 0;
  const keepOut: GroundPoint[] = [];
  for (let i = 0; i < out.length; i++) { if (i) run += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); if (run > tangent) keepOut.push(out[i]); }
  return join(keepInto, arc, keepOut);
}
export const BLENDER_SEMI_TURN_RADIUS = 13;
const westExit = filletJunction(join(approach, rearWestbound, [...westService].reverse()), [...westAccess].reverse(), BLENDER_SEMI_TURN_RADIUS);
export const BLENDER_SEMI_PATH = surfacePath(westExit);
/** Points of the J2 turning arc (off the centrelines, inside the junction apron). */
export const BLENDER_SEMI_TURN: GroundPoint[] = westExit.filter(([x, z]) => !BLENDER_ROADS.some(road => road.points.some(p => p[0] === x && p[2] === z)));
/** Bay: tractor stopped at the spur mouth so the trailer sits beside the yard east of the spur
 * (V15: the loop road leaves the spur mouth more steeply, so the bay is placed by position). */
const bayPoint: GroundPoint = [25.2, -84.8];
export const BLENDER_SEMI_BAY = BLENDER_SEMI_PATH.lengths[nearest(BLENDER_SEMI_PATH.points, bayPoint)];
/** Employee from the parked car door to the USAC entrance (V12 route, retained). */
const parked = emptyPose();
sampleTravel(BLENDER_CAR_PATH, BLENDER_CAR_PATH.total, parked);
export const BLENDER_WORKER_START: GroundPoint = [BLENDER_PARKING[0] + Math.cos(parked.angle) * 1.65, BLENDER_PARKING[1] - Math.sin(parked.angle) * 1.65];
export const BLENDER_WORKER_PATH = surfacePath([BLENDER_WORKER_START, [31, -67], [39, -67], [39, -55], [34.3, -54.1]]);
/** Forklift work, from the semi's bay pose: square to the trailer's yard side near its rear,
 * an aisle behind that, and a staging spot east of the loading spur (open yard). */
// V15: half a metre further from the loop road than V13 (its new centreline runs ~0.4 m closer).
export const FORKLIFT_POINTS = { trailer: [33.52, -74.46] as GroundPoint, aisle: [32.58, -72.25] as GroundPoint, staging: [36.38, -72.25] as GroundPoint };
/**
 * V17 trailer deck: loads sit as discrete stacks on the flatbed, one per forklift set-down, instead of
 * the V13 all-or-nothing cargo meshes (22 bags that vanished after three lifts, 16 ingot bundles that
 * appeared on the last drop). Three stacks along the deck centreline, 1.45 m apart, centred on the
 * point the V13 forks reached; the forklift arrives square to the trailer's side at each.
 */
const DECK_PITCH = 1.45;
/** Where the trailer stands while its tractor waits at the bay (kingpin, heading), from the path alone. */
export const BAY_TRAILER = (() => {
  const at = (s: number) => { const p = emptyPose(); sampleTravel(BLENDER_SEMI_PATH, s, p); return p; };
  const rear = at(BLENDER_SEMI_BAY - 2.2), front = at(BLENDER_SEMI_BAY + 2.2), tractor = at(BLENDER_SEMI_BAY);
  const heading = Math.atan2(front.x - rear.x, front.z - rear.z);
  const pin: GroundPoint = [tractor.x - Math.sin(heading) * 2.05, tractor.z - Math.cos(heading) * 2.05];
  const axle = at(BLENDER_SEMI_BAY - 2.05 - 12.26);
  return { pin, angle: Math.atan2(pin[0] - axle.x, pin[1] - axle.z) };
})();
/** Deck stacks in the trailer's kingpin frame (local z, negative toward the rear), front to rear. */
export const DECK_STACKS: readonly number[] = (() => {
  const [ax, az] = FORKLIFT_POINTS.aisle, [tx, tz] = FORKLIFT_POINTS.trailer, l = Math.hypot(tx - ax, tz - az);
  const load: GroundPoint = [tx + (tx - ax) / l * 1.81, tz + (tz - az) / l * 1.81];
  const f: GroundPoint = [Math.sin(BAY_TRAILER.angle), Math.cos(BAY_TRAILER.angle)];
  const z0 = (load[0] - BAY_TRAILER.pin[0]) * f[0] + (load[1] - BAY_TRAILER.pin[1]) * f[1];
  return [1, 0, -1].map(k => z0 + k * DECK_PITCH);
})();
/**
 * Stacks stand on the yard-side half of the deck, 0.78 m off the centreline: the forks reach in from the
 * trailer's side, the mast face stopping ~6 cm short of the deck edge (forks 1.1 m long, load centred
 * 1.81 m ahead of the forklift root, mast face 1.2 m). Trailer-local x of the stacks.
 */
const DECK_REACH = .78;
const LATERAL: GroundPoint = [Math.cos(BAY_TRAILER.angle), -Math.sin(BAY_TRAILER.angle)];
/** +1 when the aisle (yard side) is on the trailer's local +x side. */
const YARD_SIDE = (FORKLIFT_POINTS.aisle[0] - BAY_TRAILER.pin[0]) * LATERAL[0] + (FORKLIFT_POINTS.aisle[1] - BAY_TRAILER.pin[1]) * LATERAL[1] > 0 ? 1 : -1;
export const DECK_STACK_X = YARD_SIDE * DECK_REACH;
/** World point of a deck stack at the bay. */
export const deckPoint = (stack: number): GroundPoint => [
  BAY_TRAILER.pin[0] + Math.sin(BAY_TRAILER.angle) * DECK_STACKS[stack] + LATERAL[0] * DECK_STACK_X,
  BAY_TRAILER.pin[1] + Math.cos(BAY_TRAILER.angle) * DECK_STACKS[stack] + LATERAL[1] * DECK_STACK_X,
];
/** Aisle -> square to the trailer's yard side at each deck stack, the load 1.81 m ahead of the root. */
export const BLENDER_LOADING_PATHS: readonly TravelPath[] = DECK_STACKS.map((_, stack) => {
  const [dx, dz] = deckPoint(stack), [ax, az] = FORKLIFT_POINTS.aisle;
  // Into the deck from the yard side: across the trailer, away from the aisle.
  const n: GroundPoint = [-LATERAL[0] * YARD_SIDE, -LATERAL[1] * YARD_SIDE];
  const stop: GroundPoint = [dx - n[0] * 1.81, dz - n[1] * 1.81];
  // The last 1.6 m run straight in, so the chassis is square to the deck edge when it stops there.
  const square: GroundPoint = [stop[0] - n[0] * 1.6, stop[1] - n[1] * 1.6];
  const toward: GroundPoint = [square[0] - ax, square[1] - az], l = Math.hypot(...toward);
  const c1: GroundPoint = [ax + toward[0] * .4, az + toward[1] * .4], c2: GroundPoint = [square[0] - n[0] * l * .4, square[1] - n[1] * l * .4];
  const curve = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8, s = 1 - t;
    return [s * s * s * ax + 3 * s * s * t * c1[0] + 3 * s * t * t * c2[0] + t * t * t * square[0], s * s * s * az + 3 * s * s * t * c1[1] + 3 * s * t * t * c2[1] + t * t * t * square[1]] as GroundPoint;
  });
  return surfacePath(join(curve, [[square[0] + n[0] * .8, square[1] + n[1] * .8], stop]));
});
export const BLENDER_LOADING_PATH = BLENDER_LOADING_PATHS[1];
/** Three bag staging slots side by side; each trip sets down at its own slot. Two ingot-pallet
 * slots sit south of them (finished product waiting for dispatch). */
export const BLENDER_STAGING_PATHS = [-1, 0, 1].map(k => surfacePath([FORKLIFT_POINTS.aisle, [FORKLIFT_POINTS.staging[0], FORKLIFT_POINTS.staging[1] + k * 1.25]]));
export const BLENDER_INGOT_PATHS = [2.45, 3.6].map(dz => surfacePath([FORKLIFT_POINTS.aisle, [FORKLIFT_POINTS.staging[0] - .4, FORKLIFT_POINTS.staging[1] + dz]]));
export const BLENDER_STAGING_PATH = BLENDER_STAGING_PATHS[1];
export const slotOf = (path: TravelPath) => {
  const [ax, az] = path.points[0], [bx, bz] = path.points[path.points.length - 1], length = Math.hypot(bx - ax, bz - az);
  const x = bx + (bx - ax) / length * 1.81, z = bz + (bz - az) / length * 1.81;
  return { x, z, angle: Math.atan2(bx - ax, bz - az) };
};
/** Where a set-down load rests: 1.81 m ahead of the forklift root (actor library fork load). */
export const STAGING_SLOTS = BLENDER_STAGING_PATHS.map(slotOf);
export const INGOT_SLOTS = BLENDER_INGOT_PATHS.map(slotOf);
/** Construction examples, in the corrected expansion frame (pad 51 x 36.5 m). */
const pad = (x: number, z: number): GroundPoint => { const [wx, , wz] = expansionLocalToWorld([x, 0, z]); return [wx, wz]; };
// Preparation (May–September 2025) happens on the open pad before any slab exists; the
// observed conduit staging west of the pad and the crane on its north corner stay clear.
export const BLENDER_EXCAVATOR_SPOT = pad(11, 5);
export const BLENDER_LOADER_PATH = surfacePath([pad(-19, -9), pad(-12, -5.5), pad(-2, -4)]);
/** Top of the authored expansion slab (walls start at 4.0 m); crews walk on it once poured. */
export const BLENDER_SLAB_TOP = 4.0;
export const BLENDER_PAD_WALKS = [surfacePath([pad(-20, -14), pad(4, -14), pad(16, -10)]), surfacePath([pad(12, 12), pad(-8, 12), pad(-18, 6)])];

/** Trailer coupling: kingpin 2.05 m behind the tractor reference, axle centre 12.26 m behind the kingpin. */
export const TRAILER = { hitch: 2.05, axle: 12.26, kingpinHeight: 1.22 } as const;
