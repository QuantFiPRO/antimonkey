import {
BENCH,
GRADED_ROADS,
LANES,
ROADS,
TERRACES,
boxDistance,
segmentDistance,
smoothstep,
terraceAt,
terraceDistance,
type GroundPoint,
} from "../../../operations/site";
import { valueNoise } from "../noise";
import { SHOULDER } from "./terrainFields";

// ─── Clearance from roads ────────────────────────────────────────────────────

/** Exact within this many units of a road edge; beyond, a lower bound. */
const CLEARANCE_REACH = 14;
const CELL = 10;
let segments: { grid: Map<number, number[]>; list: { a: GroundPoint; b: GroundPoint; half: number }[] } | null = null;
function segmentGrid() {
  if (segments) return segments;
  const grid = new Map<number, number[]>(), list: { a: GroundPoint; b: GroundPoint; half: number }[] = [];
  for (const item of Object.values(ROADS)) {
    for (let s = 1; s < item.points.length; s++) {
      const a = item.points[s - 1], b = item.points[s], id = list.push({ a, b, half: item.width / 2 }) - 1, pad = CLEARANCE_REACH + item.width / 2;
      for (let gx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); gx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); gx++)
        for (let gz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); gz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); gz++) {
          const key = gx * 4099 + gz, cell = grid.get(key);
          if (cell) { if (cell[cell.length - 1] !== id) cell.push(id); } else grid.set(key, [id]);
        }
    }
  }
  return (segments = { grid, list });
}
/** Distance from a point to the nearest road edge (negative on a road). */
export function roadClearance(x: number, z: number): number {
  const { grid, list } = segmentGrid(), cell = grid.get(Math.floor(x / CELL) * 4099 + Math.floor(z / CELL));
  let best = CLEARANCE_REACH;
  if (cell) for (const id of cell) { const { a, b, half } = list[id]; best = Math.min(best, segmentDistance(x, z, a, b) - half); }
  return best;
}
/** Distance outside the nearest pad (0 on one), and that edge's bank. */
export function siteDistance(x: number, z: number): { distance: number; bank: number } {
  let best = { distance: Infinity, bank: 0 };
  for (const pad of Object.values(TERRACES)) {
    if (boxDistance(pad, x, z) >= best.distance) continue;
    const result = terraceDistance(pad, x, z);
    if (result.distance < best.distance) best = result;
  }
  return best;
}

// ─── Site surfaces for the ground shader ─────────────────────────────────────

/** The window the site map covers, and its resolution. Beyond it the ground is natural. */
export const SITE_MAP = { minX: -112, minZ: -82, width: 224, depth: 152, texelsPerUnit: 3 } as const;
/**
 * Four channels over the developed ground, row-major with z rising down the rows:
 *   R  gravel road surface
 *   G  yard surface (graded pad)
 *   B  disturbed ground: cut and fill banks, road shoulders
 *   A  wear: wheel tracks on roads and yard lanes, oil and tyre stains
 */
export function buildSiteMap() {
  const s = SITE_MAP.texelsPerUnit, width = SITE_MAP.width * s, height = SITE_MAP.depth * s;
  const road = new Float32Array(width * height), yard = new Float32Array(width * height), bank = new Float32Array(width * height), wear = new Float32Array(width * height);
  const each = (minX: number, maxX: number, minZ: number, maxZ: number, visit: (k: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor((minX - SITE_MAP.minX) * s)), i1 = Math.min(width - 1, Math.ceil((maxX - SITE_MAP.minX) * s));
    const j0 = Math.max(0, Math.floor((minZ - SITE_MAP.minZ) * s)), j1 = Math.min(height - 1, Math.ceil((maxZ - SITE_MAP.minZ) * s));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * width + i, SITE_MAP.minX + (i + 0.5) / s, SITE_MAP.minZ + (j + 0.5) / s);
  };
  const max = (field: Float32Array, k: number, value: number) => { if (value > field[k]) field[k] = value; };
  // Pads and their banks.
  for (const pad of Object.values(TERRACES)) {
    const xs = pad.outline.map(p => p[0]), zs = pad.outline.map(p => p[1]), reach = 7;
    each(Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach, (k, x, z) => {
      const { distance, bank: width2, wall } = terraceDistance(pad, x, z);
      max(yard, k, 1 - smoothstep(-0.2, 0.5, distance));
      // A walled edge leaves no bank; an earth bank shows raw soil a little past its toe.
      if (distance > 0 && !wall) max(bank, k, 1 - smoothstep(width2 * 0.75, width2 * 1.25 + 0.6, distance));
    });
  }
  // Gravel roads: a crisp surface, raw shoulders, wheel tracks in each lane. Distances use chords of a few samples (the
  // curves are gentle), and each texel keeps its nearest-centreline distance before any channel is written.
  const roadDistance = new Float32Array(width * height).fill(Infinity), roadHalf = new Float32Array(width * height);
  for (const id of GRADED_ROADS) {
    const item = ROADS[id], half = item.width / 2, reach = half + SHOULDER + 1.2, step = 3;
    for (let n = step; n < item.points.length + step - 1; n += step) {
      const a = item.points[n - step], b = item.points[Math.min(n, item.points.length - 1)];
      each(Math.min(a[0], b[0]) - reach, Math.max(a[0], b[0]) + reach, Math.min(a[1], b[1]) - reach, Math.max(a[1], b[1]) + reach, (k, x, z) => {
        const d = segmentDistance(x, z, a, b);
        if (d - half < roadDistance[k] - roadHalf[k]) { roadDistance[k] = d; roadHalf[k] = half; }
      });
    }
  }
  for (let k = 0; k < roadDistance.length; k++) {
    const d = roadDistance[k];
    if (d === Infinity) continue;
    const half = roadHalf[k];
    max(road, k, 1 - smoothstep(half - 0.35, half + 0.25, d));
    // Shoulders are raw cut or fill, except where they run onto a pad.
    max(bank, k, (1 - smoothstep(half + SHOULDER - 0.6, half + SHOULDER + 1.1, d)) * smoothstep(half - 0.2, half + 0.6, d) * (1 - yard[k]));
    for (const track of [half * 0.24, half * 0.72]) max(wear, k, (1 - smoothstep(0.12, 0.42, Math.abs(d - track))) * 0.85);
    max(wear, k, (1 - smoothstep(0, half, d)) * 0.25);
  }
  // Yard lanes: broad tracked bands where loaders and trucks turn.
  for (const lane of LANES) {
    for (let n = 1; n < lane.length; n++) {
      const a = lane[n - 1], b = lane[n];
      each(Math.min(a[0], b[0]) - 4, Math.max(a[0], b[0]) + 4, Math.min(a[1], b[1]) - 4, Math.max(a[1], b[1]) + 4, (k, x, z) => {
        const d = segmentDistance(x, z, a, b);
        max(wear, k, (1 - smoothstep(0.6, 3.6, d)) * 0.42);
        for (const track of [0.7, 1.9]) max(wear, k, (1 - smoothstep(0.1, 0.38, Math.abs(d - track))) * 0.7);
      });
    }
  }
  // Oil and tyre stains where vehicles stand: deterministic blots across the yards.
  for (let n = 0; n < 140; n++) {
    const x = BENCH.minX + valueNoise(n * 1.31, 0.5, 71) * (BENCH.maxX - BENCH.minX), z = BENCH.minZ + valueNoise(0.5, n * 1.73, 73) * (BENCH.maxZ - BENCH.minZ);
    const pad = terraceAt(x, z);
    if (!pad) continue;
    const r = 0.5 + valueNoise(n * 0.7, n * 0.3, 79) * 1.6;
    each(x - r, x + r, z - r, z + r, (k, px, pz) => max(wear, k, (1 - smoothstep(r * 0.3, r, Math.hypot(px - x, pz - z))) * 0.5));
  }
  const data = new Uint8Array(width * height * 4);
  for (let k = 0; k < width * height; k++) {
    data[k * 4] = Math.round(road[k] * 255); data[k * 4 + 1] = Math.round(yard[k] * 255);
    data[k * 4 + 2] = Math.round(bank[k] * 255); data[k * 4 + 3] = Math.round(wear[k] * 255);
  }
  return { data, width, height };
}
