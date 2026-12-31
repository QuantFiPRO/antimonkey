import {
GRADED_ROADS,
HIGHWAY_Y,
ROADS,
TERRACES,
TERRACE_ORDER,
TERRAIN,
VALLEY_Y,
creekZ,
segmentDistance,
smoothstep,
terraceAt,
terraceDistance,
type GroundPoint,
type Road,
} from "../../../operations/site";
import { fbm,ridged,valueNoise } from "../noise";

/**
 * The ground: a natural hillside, then the earthworks — pads cut and filled level with
 * banks between them, roads graded across the slope — held as one heightfield every
 * consumer samples (terrain mesh, trees, buildings, trucks, parcels). Pure and
 * deterministic; built once on first use.
 */

// ─── The hillside before anyone graded it ────────────────────────────────────

/** A draw running down the north slope: a meandering trough, deepest high up, gone at the valley floor. */
function gulch(x: number, z: number, cx: number, width: number, depth: number) {
  const centre = cx + 7 * Math.sin(z * 0.035 + cx);
  return depth * Math.exp(-(((x - centre) / width) ** 2)) * smoothstep(-6, 26, 30 - z);
}
/**
 * The valley's two sides and floor. The north side, which the plant is cut into, rises
 * gently from the floor and steepens towards the ridge; spurs and draws cross it, and
 * relief grows with height.
 */
export function naturalHeight(x: number, z: number) {
  const north = Math.max(0, 30 - z), south = Math.max(0, z - 60);
  let h = VALLEY_Y + north * 0.3 + Math.max(0, north - 72) * 0.24 + south * 0.3 + Math.max(0, south - 24) * 0.26;
  const relief = smoothstep(0, 34, north) + smoothstep(0, 26, south);
  // Spurs and benches on the slopes: broad ridged noise, more of it higher up.
  h += relief * (7 * ridged(x * 0.011 + 3.1, z * 0.012, 5) - 3.4 + 3.2 * (fbm(x * 0.035, z * 0.035, 9) - 0.5));
  h += Math.max(0, north - 40) / 60 * 9 * (fbm(x * 0.02 + 7, z * 0.02, 13) - 0.45);
  // Forested draws either side of the plant, and smaller ones beyond.
  h -= gulch(x, z, -104, 10, 7.5) + gulch(x, z, 96, 12, 8) + gulch(x, z, -150, 8, 5) + gulch(x, z, 148, 9, 5);
  // A little roll on the valley floor, and the creek's channel.
  h += 0.5 * (valueNoise(x * 0.07, z * 0.07, 17) - 0.5) * (1 - relief * 0.5);
  const creek = Math.max(0, 1 - Math.abs(z - creekZ(x)) / 3.4);
  return h - creek * creek * 1.5;
}

// ─── Graded heightfield ──────────────────────────────────────────────────────

/** Heightfield resolution: two samples a unit. */
export const RES = 0.5;
export const NX = Math.round(TERRAIN.width / RES) + 1, NZ = Math.round(TERRAIN.depth / RES) + 1;
const X0 = -TERRAIN.width / 2, Z0 = -TERRAIN.depth / 2;
/** Road shoulders: the cut or fill either side of a graded road. */
export const SHOULDER = 2.4;

export interface Profiled { readonly road: Road; readonly heights: Float32Array; readonly lengths: Float32Array }
/** Worker-owned sampler data. Road shapes remain in the existing site model. */
export interface TerrainCacheData {
  columns: number; rows: number; resolution: number;
  field: Float32Array;
  roads: { id: string; heights: Float32Array; lengths: Float32Array }[];
}
export let built: { field: Float32Array; roads: Map<string, Profiled> } | null = null;

export function installBuiltTerrain(terrain: NonNullable<typeof built>) {
  built = terrain;
}

export function initializeBuiltTerrain(terrain: NonNullable<typeof built>) {
  built ??= terrain;
}

const index = (i: number, j: number) => j * NX + i;
export function sampleField(field: Float32Array, x: number, z: number) {
  const fx = Math.max(0, Math.min(NX - 1.0001, (x - X0) / RES)), fz = Math.max(0, Math.min(NZ - 1.0001, (z - Z0) / RES));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = field[index(i, j)], b = field[index(i + 1, j)], c = field[index(i, j + 1)], d = field[index(i + 1, j + 1)];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Visit every heightfield sample within a box. */
function eachCell(minX: number, maxX: number, minZ: number, maxZ: number, visit: (k: number, x: number, z: number) => void) {
  const i0 = Math.max(0, Math.floor((minX - X0) / RES)), i1 = Math.min(NX - 1, Math.ceil((maxX - X0) / RES));
  const j0 = Math.max(0, Math.floor((minZ - Z0) / RES)), j1 = Math.min(NZ - 1, Math.ceil((maxZ - Z0) / RES));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(index(i, j), X0 + i * RES, Z0 + j * RES);
}
const lengthsOf = (points: readonly GroundPoint[]) => {
  const lengths = new Float32Array(points.length);
  for (let i = 1; i < points.length; i++) lengths[i] = lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return lengths;
};
/**
 * A road's level along its length. On a pad it is the pad. A ramp climbs evenly between
 * its ends. Anything else follows the ground, smoothed into a drivable grade.
 */
function profile(id: string, road: Road, field: Float32Array, previous: ReadonlyMap<string, Profiled>): Profiled {
  const { points } = road, n = points.length, lengths = lengthsOf(points), heights = new Float32Array(n);
  const junction = (x: number, z: number, fallback: number) => {
    let best = Infinity, level = fallback;
    for (const known of previous.values()) for (let j = 1; j < known.road.points.length; j++) {
      const a = known.road.points[j - 1], b = known.road.points[j], d = segmentDistance(x, z, a, b);
      if (d > known.road.width / 2 + .5 || d >= best) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = d; level = known.heights[j - 1] + (known.heights[j] - known.heights[j - 1]) * t;
    }
    return level;
  };
  if (id === "highway") heights.fill(HIGHWAY_Y);
  else if (road.ramp) {
    const from = junction(...points[0], sampleField(field, ...points[0])), to = junction(...points[n - 1], sampleField(field, ...points[n - 1]));
    for (let i = 0; i < n; i++) heights[i] = from + (to - from) * (id === "access-east" ? smoothstep(0, .68, lengths[i] / lengths[n - 1]) : lengths[i] / lengths[n - 1]);
  } else {
    const ground = points.map(point => sampleField(field, point[0], point[1])), window = 9;
    for (let i = 0; i < n; i++) {
      let sum = 0, count = 0;
      for (let k = -window; k <= window; k++) {
        const at = road.closed ? (((i + k) % (n - 1)) + (n - 1)) % (n - 1) : Math.max(0, Math.min(n - 1, i + k));
        sum += ground[at]; count++;
      }
      const pad = terraceAt(points[i][0], points[i][1]);
      heights[i] = pad ? pad.y : sum / count;
    }
  }
  // Side roads meet the already-graded road, not the natural hillside beneath it.
  // Feather the junction over the shoulder to prevent a cliff at intersecting roads.
  for (let i = 0; i < n; i++) {
    const [x, z] = points[i]; let best = Infinity, level = heights[i], influence = 0;
    for (const known of previous.values()) for (let j = 1; j < known.road.points.length; j++) {
      const a = known.road.points[j - 1], b = known.road.points[j], half = known.road.width / 2;
      const d = segmentDistance(x, z, a, b);
      if (d >= half + SHOULDER || d >= best) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = d; level = known.heights[j - 1] + (known.heights[j] - known.heights[j - 1]) * t;
      influence = 1 - smoothstep(half, half + SHOULDER, d);
    }
    heights[i] += (level - heights[i]) * influence;
  }
  return { road, heights, lengths };
}

/** The same operation order in both paths: workers drain this synchronously;
 * hosts without workers yield between bounded row/road batches. */
export function* build() {
  // The natural hillside is smooth at this scale: evaluate it every other sample and interpolate between.
  const field = new Float32Array(NX * NZ), CX = (NX - 1) / 2 + 1, CZ = (NZ - 1) / 2 + 1, coarse = new Float32Array(CX * CZ);
  for (let j = 0; j < CZ; j++) {
    for (let i = 0; i < CX; i++) coarse[j * CX + i] = naturalHeight(X0 + i * 2 * RES, Z0 + j * 2 * RES);
    if (j % 8 === 7) yield;
  }
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const ci = Math.min(CX - 2, i >> 1), cj = Math.min(CZ - 2, j >> 1), u = (i - ci * 2) / 2, v = (j - cj * 2) / 2;
      const a = coarse[cj * CX + ci], b = coarse[cj * CX + ci + 1], c = coarse[(cj + 1) * CX + ci], d = coarse[(cj + 1) * CX + ci + 1];
      field[index(i, j)] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    if (j % 16 === 15) yield;
  }
  // Pads, lowest first: each is level inside its outline and banks out to the ground beyond.
  for (const id of TERRACE_ORDER) {
    const pad = TERRACES[id], reach = Math.max(...pad.edges.map(edge => edge.bank)) + RES;
    const xs = pad.outline.map(p => p[0]), zs = pad.outline.map(p => p[1]);
    eachCell(Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach, (k, x, z) => {
      const { distance, bank } = terraceDistance(pad, x, z);
      const weight = distance <= 0 ? 1 : 1 - smoothstep(0, bank, distance);
      if (weight > 0) field[k] += (pad.y - field[k]) * weight;
    });
    yield;
  }
  // Roads: each sample takes the level of the road that holds it most firmly.
  const roads = new Map<string, Profiled>();
  const weight = new Float32Array(NX * NZ), level = new Float32Array(NX * NZ), nearest = new Float32Array(NX * NZ).fill(Infinity);
  for (const id of ["highway", ...GRADED_ROADS]) {
    const graded = profile(id, ROADS[id], field, roads), half = graded.road.width / 2, reach = half + SHOULDER;
    roads.set(id, graded);
    const { points } = graded.road;
    for (let s = 1; s < points.length; s++) {
      const a = points[s - 1], b = points[s], ha = graded.heights[s - 1], hb = graded.heights[s];
      const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz || 1;
      eachCell(Math.min(a[0], b[0]) - reach, Math.max(a[0], b[0]) + reach, Math.min(a[1], b[1]) - reach, Math.max(a[1], b[1]) + reach, (k, x, z) => {
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
        const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
        const w = 1 - smoothstep(half, reach, d);
        // Adjacent segments all have full influence inside the road. Prefer the
        // nearest centreline there; first-segment wins creates small vertical steps.
        if (w > weight[k] || (w === weight[k] && d < nearest[k])) { weight[k] = w; nearest[k] = d; level[k] = ha + (hb - ha) * t; }
      });
      if (s % 24 === 0) yield;
    }
    yield;
  }
  for (let k = 0; k < field.length; k++) {
    if (weight[k] > 0) field[k] += (level[k] - field[k]) * weight[k];
    if (k % 16384 === 16383) yield;
  }
  return { field, roads };
}
export const ground = () => {
  if (!built) {
    const steps = build();
    let next = steps.next();
    while (!next.done) next = steps.next();
    built = next.value;
  }
  return built;
};
