import { DEG, ROADS, TERRACES, TERRAIN, toWorld, type GroundPoint } from "../../../operations/site";

/** Art-directed geometry, NOT a surveyed plant plan. X/Z are ground coordinates; north is -Z (screen top). */
export type { GroundPoint } from "../../../operations/site";
export {
  BENCH, HIGHWAY_Y, HIGHWAY_Z, ROADS, TERRACES, TERRAIN, VALLEY_Y, creekZ, onBench, terraceAt,
} from "../../../operations/site";
export { groundHeight, roadClearance, siteDistance, terrainHeight } from "../terrain";

export const OVERHEAD_CAMERA = { position: [0, 140, 0] as const, up: [0, 0, -1] as const, target: [0, 0, 0] as const };

/** The plant fills the middle; overlays sit on the hills above and below it. */
export function overheadZoom(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.max(Math.min(width / 184, height / 130), width / TERRAIN.width, height / TERRAIN.depth);
}
/** The static plan drawn when WebGL is unavailable: an SVG viewBox over the site, scaled to cover (slice). */
export const FALLBACK_VIEW = { minX: -86, minZ: -58, width: 172, depth: 112 } as const;
/** World → pixels on the static plan, so map-pinned overlays still land on it. */
export function groundToPlan([x, z]: GroundPoint, width: number, height: number) {
  const scale = Math.max(width / FALLBACK_VIEW.width, height / FALLBACK_VIEW.depth);
  const cx = FALLBACK_VIEW.minX + FALLBACK_VIEW.width / 2, cz = FALLBACK_VIEW.minZ + FALLBACK_VIEW.depth / 2;
  return { left: width / 2 + (x - cx) * scale, top: height / 2 + (z - cz) * scale };
}
/** World → canvas pixels. The orthographic camera is centred and north-up, so this is linear. */
export function groundToScreen([x, z]: GroundPoint, width: number, height: number) {
  const zoom = overheadZoom(width, height);
  return { left: width / 2 + x * zoom, top: height / 2 + z * zoom };
}

const UPPER = TERRACES.upper.frame, STORE = TERRACES.store.frame, LOWER = TERRACES.lower.frame;
/** A point in a turned yard's own coordinates. */
export const upper = (lx: number, lz: number) => toWorld(UPPER, lx, lz);
export const store = (lx: number, lz: number) => toWorld(STORE, lx, lz);
export const lower = (lx: number, lz: number) => toWorld(LOWER, lx, lz);

export type ZoneId =
  | "receiving" | "raw-yard" | "flake-store" | "preparation" | "legacy" | "smelting"
  | "mining" | "refining" | "casting" | "finished" | "dispatch" | "offgas" | "support" | "downslope";
/** What a click in the scene picked. */
export type FoundrySelection = { kind: "furnace"; id: string } | { kind: "zone"; id: ZoneId; /** Optional authored building identity when multiple buildings share an illustrative process role. */ objectId?: string } | null;
/** A footprint: its centre, its size along its own axes, and its turn (positive clockwise on screen). */
export interface Zone { readonly center: GroundPoint; readonly size: readonly [number, number]; readonly label: string; readonly angle?: number }
/** Footprints double as highlight areas and pick volumes. Turned with their yard where the yard is turned. */
export const ZONES: Readonly<Record<ZoneId, Zone>> = {
  mining: { center: [71, -48], size: [15, 13], label: "Stibnite Hill" },
  receiving: { center: upper(-17, 0.5), size: [14, 11], label: "Receiving", angle: UPPER.angle },
  "raw-yard": { center: upper(8, -0.5), size: [24, 13], label: "Feed bag yard", angle: UPPER.angle },
  "flake-store": { center: store(-2, 1), size: [13, 9], label: "Metal flake store", angle: STORE.angle },
  preparation: { center: [-50, -15], size: [10, 9], label: "Preparation" },
  legacy: { center: [-46, -5], size: [15, 9], label: "Legacy smelter" },
  smelting: { center: [-13, -10], size: [36, 22], label: "Nine-furnace hall" },
  refining: { center: [13, -5], size: [8, 7], label: "Refining" },
  casting: { center: [24, -4], size: [11, 4], label: "Casting line" },
  finished: { center: [36, -11], size: [11, 13], label: "Finished stock" },
  dispatch: { center: lower(37, 0.5), size: [14, 10], label: "Dispatch", angle: LOWER.angle },
  offgas: { center: [14, -16], size: [16, 9], label: "Off-gas / baghouse" },
  support: { center: lower(-14, 0), size: [34, 10], label: "Offices · lab · shop", angle: LOWER.angle },
  downslope: { center: [-55, 6], size: [7, 15.5], label: "Hillside incline", angle: -23 * DEG },
};
/** Nine installed vessels, west → east, north → south. Labels are illustrative, not plant numbering. */
export const FURNACE_SLOTS: readonly { id: string; x: number; z: number }[] = [-16.5, -10, -3.5].flatMap((z, row) =>
  [-24, -13, -2].map((x, column) => ({ id: `F${row * 3 + column + 1}`, x, z })));
export const FURNACE_RADIUS = 2;
/** Hall internals: a distribution conveyor on the west wall, a feed belt north of each row, a launder south of it. */
export const HALL = { minX: -31, maxX: 5, minZ: -21, maxZ: 1, height: 9, feedX: -29.2, collectX: 3.2 } as const;
export const rowFeedZ = (z: number) => z - 2.9;
export const rowLaunderZ = (z: number) => z + 2.9;
/** The process illustrations borrow one vessel each. Neither implies which furnaces actually ran. */
export const ILLUSTRATED_VESSELS = { purchased: "F4", bolivia: "F1" } as const;
/** The legacy plant's single drawn vessel stands for a process, not a verified furnace count. */
export const LEGACY_VESSEL: GroundPoint = [-49.5, -4];
export const KETTLES: readonly GroundPoint[] = [[11, -6.6], [14.6, -3.4]];
export const CASTING_LINE = { from: [19, -4] as GroundPoint, to: [29, -4] as GroundPoint };
/** The office block on the lower yard, straight below the furnace hall. */
export const MAIN_SHOP = (() => { const [x, z] = lower(-14, -0.5); return { x, z, w: 14, d: 7, angle: LOWER.angle } as const; })();
/**
 * Where the capacity readout sits: below the furnace hall, on the office block's roof in
 * the lower yard. The block never changes, so the readout keeps its place as the hall
 * evolves from steel frame to finished building.
 */
export const CAPACITY_ANGLE = MAIN_SHOP.angle;
export const CAPACITY_ANCHOR: GroundPoint = [MAIN_SHOP.x, MAIN_SHOP.z];

// ─── Trucks follow the roads ─────────────────────────────────────────────────

function nearest(points: readonly GroundPoint[], [x, z]: GroundPoint) {
  let best = Infinity, at = 0;
  points.forEach(([px, pz], i) => { const d = (px - x) ** 2 + (pz - z) ** 2; if (d < best) { best = d; at = i; } });
  return at;
}
/** The stretch of a road between two points on it. On the closed ring, `direction` picks which way round. */
function along(id: string, from: GroundPoint, to: GroundPoint, direction: 1 | -1 = 1): GroundPoint[] {
  const { points, closed } = ROADS[id], i = nearest(points, from), j = nearest(points, to);
  if (!closed) return i <= j ? points.slice(i, j + 1) : points.slice(j, i + 1).reverse();
  const n = points.length - 1, out: GroundPoint[] = [];
  for (let k = i; ; k = (k + direction + n) % n) { out.push(points[k]); if (k === j % n || out.length > n + 1) break; }
  return out;
}
const join = (...parts: GroundPoint[][]) => parts.flat().filter((point, i, all) => i === 0 || Math.hypot(point[0] - all[i - 1][0], point[1] - all[i - 1][1]) > .01);
/** Offset a path to the right of its direction of travel: right-hand traffic. */
function keepRight(path: readonly GroundPoint[], offset: number): GroundPoint[] {
  return path.map((point, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return [point[0] - (dz / length) * offset, point[1] + (dx / length) * offset] as GroundPoint;
  });
}
/** Points closer than `gap` merge, so a joined path has no zero-length steps. */
const tidy = (path: readonly GroundPoint[], gap = 0.6) => path.filter((point, i) => i === 0 || i === path.length - 1 || Math.hypot(point[0] - path[i - 1][0], point[1] - path[i - 1][1]) >= gap);

const RECEIVING_STOP = upper(-20, 2.6), DISPATCH_STOP = lower(36, 2.5);
/** Inbound feed: along the highway, up the wrap road's west side, into the upper yard to the scale. */
const receiveRoute = join([[-196, 36], [-52, 36]], along("wrap", [-52, 36], [-83.8, -30]), ROADS.receiving.points.slice(), [RECEIVING_STOP]);
/** Outbound product: along the highway from the east and up the short road to the lower yard's apron. */
const dispatchRoute = join([[196, 36], [59.5, 36]], ROADS["access-east"].points.slice().reverse(), [DISPATCH_STOP]);
/** Illustrative truck paths along the graded roads, right-hand traffic. None represents a documented shipment. */
export const TRUCK_PATHS: Record<"receiveIn" | "receiveOut" | "dispatchIn" | "dispatchOut", readonly GroundPoint[]> = {
  receiveIn: tidy(keepRight(receiveRoute, 1.3)),
  receiveOut: tidy(keepRight([...receiveRoute].reverse(), 1.3)),
  dispatchIn: tidy(keepRight(dispatchRoute, 1.3)),
  dispatchOut: tidy(keepRight([...dispatchRoute].reverse(), 1.3)),
};
// The loading stop is one physical point, not two lane-offset endpoints. Merge
// departures into the other lane gradually while clearing the loading apron.
for (const [arrival, departure] of [["receiveIn", "receiveOut"], ["dispatchIn", "dispatchOut"]] as const) {
  const arrivalPath = TRUCK_PATHS[arrival], from = arrivalPath[arrivalPath.length - 1], path = TRUCK_PATHS[departure];
  const dx = from[0] - path[0][0], dz = from[1] - path[0][1];
  let distance = 0;
  TRUCK_PATHS[departure] = path.map((p, i) => {
    if (i) distance += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
    const blend = Math.max(0, 1 - distance / 12);
    return [p[0] + dx * blend, p[1] + dz * blend];
  });
}

export function pointAlong(path: readonly GroundPoint[], progress: number): { x: number; z: number; angle: number } {
  if (path.length > 1 && progress >= 1) {
    // Exact endpoints: parked material and vehicles sit precisely at their stop.
    const a = path[path.length - 2], b = path[path.length - 1];
    return { x: b[0], z: b[1], angle: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }
  const lengths = path.slice(1).map((point, index) => Math.hypot(point[0] - path[index][0], point[1] - path[index][1]));
  let distance = Math.max(0, Math.min(1, progress)) * lengths.reduce((sum, length) => sum + length, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (distance <= lengths[i] || i === lengths.length - 1) {
      const mix = lengths[i] === 0 ? 0 : Math.min(1, distance / lengths[i]);
      const a = path[i], b = path[i + 1];
      return { x: a[0] + (b[0] - a[0]) * mix, z: a[1] + (b[1] - a[1]) * mix, angle: Math.atan2(b[0] - a[0], b[1] - a[1]) };
    }
    distance -= lengths[i];
  }
  return { x: path[0][0], z: path[0][1], angle: 0 };
}

/** Leg progress with a gentle start and stop: vehicles ease out of and into their stops. */
export const easeLeg = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
export function seededRandom(seed: number) {
  return () => { seed = (Math.imul(1664525, seed) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
}
