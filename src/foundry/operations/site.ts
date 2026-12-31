/**
 * The Thompson Falls site as pure data: the hillside, the terraces cut into it, the
 * roads graded across it. Art-directed after aerial views of the real complex (a set
 * of linked metal buildings on benches at different levels in a forested gulch, a
 * gravel road wrapping round them), NOT a survey: no footprint, height or distance
 * here is measured. X is east, Z is south (north is screen-up), units are roughly
 * metres, Y is up.
 */
export type GroundPoint = readonly [number, number];

/** The rendered landscape. The camera never shows past it. */
export const TERRAIN = { width: 360, depth: 280 } as const;
/** The valley floor: the highway and the creek run along it, below the plant. */
export const VALLEY_Y = -10;
export const HIGHWAY_Z = 36;
export const HIGHWAY_Y = VALLEY_Y;
export const CREEK_Z = 47;
export const creekZ = (x: number) => CREEK_Z + 3.2 * Math.sin(x * 0.045) + 1.4 * Math.sin(x * 0.11 + 1.7);

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
export const smoothstep = (edge0: number, edge1: number, value: number) => { const t = clamp01((value - edge0) / (edge1 - edge0)); return t * t * (3 - 2 * t); };
export const DEG = Math.PI / 180;

// ─── Frames: each terrace is laid out in its own turned coordinates ─────────

/** A local frame on the ground: its centre and its turn (positive turns clockwise on screen). */
export interface Frame { readonly cx: number; readonly cz: number; readonly angle: number }
export function toWorld(frame: Frame, lx: number, lz: number): GroundPoint {
  const c = Math.cos(frame.angle), s = Math.sin(frame.angle);
  return [frame.cx + lx * c - lz * s, frame.cz + lx * s + lz * c];
}

// ─── Terraces ────────────────────────────────────────────────────────────────

export type TerraceId = "upper" | "store" | "process" | "lower" | "east" | "annex";
/** One edge of a terrace outline and the width of the bank below or above it: wide for an earth cut, narrow where a retaining wall holds it. */
export interface TerraceEdge { readonly a: GroundPoint; readonly b: GroundPoint; readonly bank: number; readonly wall: boolean }
export interface Terrace {
  readonly id: TerraceId; readonly label: string;
  readonly frame: Frame; readonly width: number; readonly depth: number;
  /** The graded level of the pad. */
  readonly y: number;
  readonly outline: readonly GroundPoint[];
  readonly edges: readonly TerraceEdge[];
  /** The outline's bounding box: cheap rejection before any exact test. */
  readonly box: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
}
/** An outline vertex: where it is, and the bank (and whether a wall holds it) on the edge that starts there. */
type Vertex = readonly [x: number, z: number, bank: number, wall?: boolean];
function terrace(id: TerraceId, label: string, frame: Frame, width: number, depth: number, y: number, vertices: readonly Vertex[]): Terrace {
  const outline = vertices.map(([x, z]) => [x, z] as GroundPoint);
  const edges = vertices.map(([, , bank, wall], i): TerraceEdge => ({ a: outline[i], b: outline[(i + 1) % outline.length], bank: wall ? 1.1 : bank, wall: !!wall }));
  const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
  return { id, label, frame, width, depth, y, outline, edges, box: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) } };
}

/**
 * Three benches stepping down the hillside to the valley, and a small utility pad.
 * Outlines are drawn by hand to follow the slope, each a different length and set
 * a little off the one above: the upper yard takes deliveries and holds feed, the
 * process bench holds the furnaces, the lower yard holds offices and dispatch.
 * Retaining walls hold the steepest steps between benches; elsewhere the cut and
 * fill banks are bare earth.
 */
export const TERRACES: Readonly<Record<TerraceId, Terrace>> = {
  upper: terrace("upper", "Upper yard", { cx: -45, cz: -37, angle: -6 * DEG }, 50, 16, 5.5, [
    [-73, -38, 4], [-66, -45, 5], [-50, -48, 5.5], [-32, -47.5, 5.5], [-20, -44, 4], [-16.5, -37, 3.5], [-22, -30.5, 3, true],
    [-40, -28, 3, true], [-55, -27, 3.5], [-68, -30, 4],
  ]),
  store: terrace("store", "Upper store yard", { cx: 6, cz: -42, angle: -8 * DEG }, 36, 14, 8, [
    [-14, -46.5, 5], [2, -51, 5.5], [18, -49.5, 5], [27, -43, 4.5], [25, -35.5, 4], [12, -33.5, 6], [-6, -34, 6], [-14, -38.5, 3],
  ]),
  process: terrace("process", "Process bench", { cx: -10, cz: -9.5, angle: 0 }, 104, 24, 0, [
    [-64, -20, 3], [-48, -23, 3], [-20, -22.6, 3], [6, -22.6, 3.2], [24, -21.2, 3.5], [38, -19.6, 4], [44.5, -14, 3], [44.5, -4, 3.5],
    [38.5, 1.6, 3.5, true], [16, 2.6, 3, true], [-8, 3.1, 3, true], [-30, 3.6, 3.5], [-50, 2.6, 4], [-62.5, -2, 4.5], [-66.5, -11, 4.5],
  ]),
  lower: terrace("lower", "Lower yard", { cx: 10, cz: 15.5, angle: 5 * DEG }, 92, 15, -4.5, [
    [-36, 7.5, 3], [-20, 6, 3], [0, 7.5, 3], [20, 9.6, 3], [38, 11, 3.5], [53, 13.5, 4], [58.5, 18.5, 5], [55.5, 25, 6], [38, 25.8, 6],
    [16, 24.2, 6], [-4, 22.4, 6], [-22, 21.4, 5.5], [-34, 18.5, 4.5], [-38.5, 13, 4],
  ]),
  east: terrace("east", "Utility pad", { cx: 53, cz: -16, angle: -10 * DEG }, 12, 17, 1.5, [
    [47, -24.5, 3], [56, -26.5, 3.5], [60.5, -18, 4], [58.5, -7.5, 3], [49.5, -6.8, 2], [46.6, -15, 2],
  ]),
  /** A small pad below the process bench's south-west corner, where a building steps down the slope. */
  annex: terrace("annex", "Lower annex", { cx: -53, cz: 10, angle: -23 * DEG }, 8, 8, -3.5, [
    [-58.2, 7.9, 2.5], [-50.9, 4.76, 2.5], [-47.8, 12.1, 3], [-55.1, 15.2, 3],
  ]),
};
/** Grading order: lower pads first, so a higher pad's bank wins where two meet. */
export const TERRACE_ORDER: readonly TerraceId[] = ["lower", "annex", "process", "east", "upper", "store"];

export function insidePolygon(x: number, z: number, polygon: readonly GroundPoint[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function segmentDistance(x: number, z: number, [ax, az]: GroundPoint, [bx, bz]: GroundPoint) {
  const dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz;
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2)) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
/** A lower bound on the distance from a point to a terrace: its distance to the bounding box. */
export function boxDistance({ box }: Terrace, x: number, z: number) {
  return Math.hypot(Math.max(0, box.minX - x, x - box.maxX), Math.max(0, box.minZ - z, z - box.maxZ));
}
/** Distance outside a terrace (0 inside) and the bank of the nearest edge. */
export function terraceDistance(terrace: Terrace, x: number, z: number): { distance: number; bank: number; wall: boolean } {
  if (boxDistance(terrace, x, z) === 0 && insidePolygon(x, z, terrace.outline)) return { distance: 0, bank: 0, wall: false };
  let best = Infinity, bank = 0, wall = false;
  for (const edge of terrace.edges) {
    const d = segmentDistance(x, z, edge.a, edge.b);
    if (d < best) { best = d; bank = edge.bank; wall = edge.wall; }
  }
  return { distance: best, bank, wall };
}
/** The terrace a point stands on, if any. */
export function terraceAt(x: number, z: number): Terrace | null {
  for (let i = TERRACE_ORDER.length - 1; i >= 0; i--) {
    const pad = TERRACES[TERRACE_ORDER[i]], { box } = pad;
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ && insidePolygon(x, z, pad.outline)) return pad;
  }
  return null;
}
/** Every pad's extent, for framing: the developed site. */
export const BENCH = (() => {
  const points = Object.values(TERRACES).flatMap(item => item.outline);
  return {
    minX: Math.min(...points.map(p => p[0])), maxX: Math.max(...points.map(p => p[0])),
    minZ: Math.min(...points.map(p => p[1])), maxZ: Math.max(...points.map(p => p[1])),
  } as const;
})();
/** Inside any pad, or within `margin` of one. */
export function onBench(x: number, z: number, margin = 0) {
  if (x < BENCH.minX - margin || x > BENCH.maxX + margin || z < BENCH.minZ - margin || z > BENCH.maxZ + margin) return false;
  for (const item of Object.values(TERRACES)) if (boxDistance(item, x, z) <= margin && terraceDistance(item, x, z).distance <= margin) return true;
  return false;
}

// ─── Roads ───────────────────────────────────────────────────────────────────

/** Centripetal-ish Catmull-Rom through control points, sampled about every `step` units. */
export function spline(points: readonly GroundPoint[], closed: boolean, step = 1): GroundPoint[] {
  const n = points.length, at = (i: number) => points[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
  const out: GroundPoint[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const samples = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < samples; k++) {
      const t = k / samples, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(closed ? out[0] : points[n - 1]);
  return out;
}
export interface Road {
  readonly points: readonly GroundPoint[];
  readonly width: number;
  readonly paved: boolean;
  /** A ramp climbs evenly from its first point's level to its last, instead of following the ground. */
  readonly ramp?: boolean;
  readonly closed?: boolean;
}
const road = (control: readonly GroundPoint[], width: number, options: { paved?: boolean; ramp?: boolean; closed?: boolean } = {}): Road =>
  ({ points: spline(control, !!options.closed), width, paved: !!options.paved, ramp: options.ramp, closed: options.closed });

/**
 * The gravel road that wraps the facility: up from the highway in a long curve on the
 * west, across the slope above the upper yard, then down the east side in a tighter
 * bend to the lower yard. Its line follows the ground rather than a geometric figure.
 */
const WRAP: readonly GroundPoint[] = [
  [-52, HIGHWAY_Z], [-58, 30], [-71, 23], [-80.5, 9], [-84, -7], [-86.5, -22], [-81, -37], [-69, -50], [-51, -56], [-31, -54.6],
  [-12, -57.5], [9, -61.5], [29, -59], [44, -51.5], [57, -44.5], [63.5, -34.5], [60, -25], [62.5, -13.5], [69, -3], [66, 8.5], [57.5, 16.5], [51, 21],
];
export const ROADS: Readonly<Record<string, Road>> = {
  highway: { points: [[-200, HIGHWAY_Z], [200, HIGHWAY_Z]], width: 7, paved: true },
  wrap: road(WRAP, 5),
  /** Out from the lower yard's dispatch apron to the highway. */
  "access-east": road([[52.5, 22.6], [57.5, 28.5], [59.5, HIGHWAY_Z]], 5.5, { ramp: true }),
  /** Into the upper yard at its west end, where deliveries are weighed. */
  receiving: road([[-83.8, -30], [-77, -34], [-70.5, -35.5]], 4.6, { ramp: true }),
  /** Between benches: up from the feed yard to the store yard; down from the feed yard to the process bench at the west; from the process bench to the lower yard at the east. */
  "ramp-store": road([[-22, -38], [-16.5, -40.6], [-10.5, -41.2]], 4.2, { ramp: true }),
  "ramp-west": road([[-58, -30], [-69, -29], [-72, -16], [-60, -11.5]], 4.4, { ramp: true }),
  "ramp-east": road([[40, -2.5], [48, 0.5], [51, 6], [48, 14.5]], 4.6, { ramp: true }),
  /** From the store yard's east end, down and round to the process bench's north-east corner. */
  "ramp-north": road([[16, -35.8], [28, -33], [36, -27], [35, -20], [28, -17.5]], 4.4, { ramp: true }),
  /** The wrap road to the utility pad and on to the process bench. */
  service: road([[65.8, -8.5], [57, -13], [41, -11]], 4.4),
  /** The lower yard's west end out to the wrap road. */
  "lower-west": road([[-36, 13.5], [-46, 18], [-56, 20.5], [-65, 20]], 4.4),
  "parking-access": road([[52.5, 22.6], [41, 22.9], toWorld(TERRACES.lower.frame, 18, 5.3), toWorld(TERRACES.lower.frame, 3, 5.3)], 4.2),
  "construction-access": road([[-60, -11.5], [-62, -22], [-56, -25.5], [-43, -25.5], [-37, -21], [-37, -5]], 4.2, { ramp: true }),
  "construction-link": road([[-85, -29], [-77, -31], [-69, -29]], 4.4, { ramp: true }),
};
/** Roads drawn but not graded: the highway sits on the flat valley floor already. */
export const GRADED_ROADS = Object.keys(ROADS).filter(id => id !== "highway");

/** Vehicle wear inside the yards: where loaders and trucks run, the gravel is tracked and darker. */
export const LANES: readonly (readonly GroundPoint[])[] = [
  spline([[-70.5, -35.5], [-56, -33.5], [-40, -33], [-24, -35.5], [-16.5, -40.6]], false),
  spline([[-10.5, -41.2], [4, -38.6], [16, -35.8]], false),
  spline([[-60, -11.5], [-50, -19.6], [-10, -20.8], [20, -19.4], [28, -17.5]], false),
  spline([[-60, -1], [-30, 0.8], [0, 1.2], [30, 0.2], [40, -2.5]], false),
  spline([[-36, 13.5], [-10, 18.6], [20, 21], [48, 14.5], [52.5, 21]], false),
];
