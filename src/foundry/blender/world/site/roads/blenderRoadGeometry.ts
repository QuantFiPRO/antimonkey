/**
 * V15.1 road surface: one graded model of the V15 lanes that the ribbons, the vehicles, the
 * terrain and everything placed on the ground share.
 *
 * V15 draped each lane ribbon edge by edge on the exported ground grid. Where the photographed
 * loop road runs along the pad edge, the exported terrain falls away under its outer half: the two
 * edges sat up to ~3 m apart in height (a ~24° bank) and the ground between them bulged up to
 * 0.6 m through the straight cross-section. The vehicles followed a third height (the ground under
 * the centreline).
 *
 * Here each lane is a smooth centreline (centripetal Catmull-Rom through the authored points, so
 * the photo-traced points are kept) with a long section: a smoothed fit of the ground across the
 * lane, pinned where it meets other roads and bounded so that the batters never undermine or bury
 * anything standing beside it (bags, the feed store, the silo). The cross-section is level apart
 * from a 1 % gravel crown. The ground is then graded to it: a short flat toe beyond each edge, a
 * 1:1 cut batter up into higher ground and a 1:1.5 fill batter down to lower ground, meeting the
 * exported terrain where they cross it. Nothing beyond that reach changes.
 */
export const EARTHWORK = {
  /** Spacing of the long-section samples (metres). */
  step: 1,
  /** Gravel crown: fall per metre from the centreline to each edge. */
  crown: .01,
  /** Flat toe beyond each road edge before a batter starts. */
  toe: .5,
  /** Cut batter (rise per metre) and fill batter (fall per metre). */
  cutSlope: 1, fillSlope: 1 / 1.5,
  /** Farthest a batter can reach beyond the toe (metres); every batter meets the ground well inside it. */
  reach: 12,
  /** The ground under a drawn ribbon sits this far below the road surface, so it never shows through. */
  bandDrop: .03,
  /** Steepest long-section grade (rise per metre). Pins and clearance bounds are widened by it first,
   * so the fit can always reach them along a drivable grade. */
  maxGrade: .06,
  /** Smallest vertical-curve radius over a crest or through a sag (metres). */
  curveRadius: 80,
  /** Second-difference weight of the long-section fit (1 m samples): rounds grade changes over ~10 m. */
  smoothing: 800,
  /** Deepest cut at a road edge (metres): beyond it the road rises instead of digging further. */
  maxCut: 1.5,
  /** How far the ground under anything standing beside a road may move. */
  tolerance: .03,
} as const;
/** Height of each drawn lane above its graded surface. Later lanes sit a centimetre higher, so a
 * junction overlap always draws one ribbon over the other instead of fighting for depth. */
export const LANE_LIFT: Readonly<Record<string, number>> = { Rear_Service: .04, Yard_Internal: .05, Expansion_Link: .055, Entrance_Branch: .06 };
export const laneLift = (name: string) => LANE_LIFT[name] ?? .04;

// ---- centreline ----

export type P2 = readonly [number, number];
/** Centripetal Catmull-Rom through every authored point (Barry–Goldman), sampled densely. */
export function smoothCentreline(points: readonly (readonly number[])[], perMetre = 4): [number, number][] {
  const P: P2[] = points.map(p => [p[0], p[1]] as const);
  if (P.length < 2) return P.map(p => [p[0], p[1]]);
  const ends: P2[] = [[2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], [2 * P[P.length - 1][0] - P[P.length - 2][0], 2 * P[P.length - 1][1] - P[P.length - 2][1]]];
  const all = [ends[0], ...P, ends[1]];
  const knot = (a: P2, b: P2) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  const lerp = (a: P2, b: P2, ta: number, tb: number, t: number): P2 => { const u = (t - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
  const out: [number, number][] = [];
  for (let i = 1; i < all.length - 2; i++) {
    const p0 = all[i - 1], p1 = all[i], p2 = all[i + 1], p3 = all[i + 2];
    const t0 = 0, t1 = t0 + knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * perMetre));
    for (let k = 0; k < n; k++) {
      const t = t1 + (t2 - t1) * k / n;
      const a1 = lerp(p0, p1, t0, t1, t), a2 = lerp(p1, p2, t1, t2, t), a3 = lerp(p2, p3, t2, t3, t);
      const b1 = lerp(a1, a2, t0, t2, t), b2 = lerp(a2, a3, t1, t3, t);
      const c = lerp(b1, b2, t1, t2, t);
      out.push([c[0], c[1]]);
    }
  }
  out.push([P[P.length - 1][0], P[P.length - 1][1]]);
  return out;
}
/** Even arc-length resampling of a dense polyline (`count` points from end to end). */
export function resampleEven(line: readonly P2[], step: number): { x: Float64Array; z: Float64Array; length: number } {
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const length = run[run.length - 1], count = Math.max(2, Math.round(length / step) + 1);
  const x = new Float64Array(count), z = new Float64Array(count);
  let j = 1;
  for (let i = 0; i < count; i++) {
    const s = length * i / (count - 1);
    while (j < run.length - 1 && run[j] < s) j++;
    const t = (s - run[j - 1]) / (run[j] - run[j - 1] || 1);
    x[i] = line[j - 1][0] + (line[j][0] - line[j - 1][0]) * t; z[i] = line[j - 1][1] + (line[j][1] - line[j - 1][1]) * t;
  }
  return { x, z, length };
}

// ---- nearest point on a lane (uniform grid of segment buckets) ----

const CELL = 8;
interface SegmentIndex { minX: number; minZ: number; cols: number; rows: number; cells: Int32Array[] }
export function buildIndex(x: Float64Array, z: Float64Array, reach: number): SegmentIndex {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < x.length; i++) { minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]); minZ = Math.min(minZ, z[i]); maxZ = Math.max(maxZ, z[i]); }
  minX -= reach; minZ -= reach; maxX += reach; maxZ += reach;
  const cols = Math.max(1, Math.ceil((maxX - minX) / CELL)), rows = Math.max(1, Math.ceil((maxZ - minZ) / CELL));
  const lists: number[][] = Array.from({ length: cols * rows }, () => []);
  for (let i = 0; i < x.length - 1; i++) {
    const c0 = Math.max(0, Math.floor((Math.min(x[i], x[i + 1]) - reach - minX) / CELL)), c1 = Math.min(cols - 1, Math.floor((Math.max(x[i], x[i + 1]) + reach - minX) / CELL));
    const r0 = Math.max(0, Math.floor((Math.min(z[i], z[i + 1]) - reach - minZ) / CELL)), r1 = Math.min(rows - 1, Math.floor((Math.max(z[i], z[i + 1]) + reach - minZ) / CELL));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) lists[r * cols + c].push(i);
  }
  return { minX, minZ, cols, rows, cells: lists.map(list => Int32Array.from(list)) };
}

export interface LanePoint {
  /** Arc length of the nearest centreline point. */
  s: number;
  /** Signed offset across the lane (left of travel is positive), and the true distance (end caps round). */
  offset: number; distance: number;
}
export interface LaneSurface {
  readonly name: string; readonly width: number; readonly half: number; readonly lift: number;
  /** Even samples along the smoothed centreline: position, arc length and the crown height (no lift). */
  readonly x: Float64Array; readonly z: Float64Array; readonly s: Float64Array; readonly h: Float64Array;
  readonly spacing: number; readonly length: number;
  /** The exported ground averaged across the lane at each sample (what the long section fits). */
  readonly ground: Float64Array;
  /** Samples where the fit was pinned to a joining road, or held by something standing beside the lane. */
  readonly pinned: readonly number[]; readonly held: readonly number[];
  /** The clearance bounds on the crown height at each sample (before widening by the grade limit). */
  readonly lower: Float64Array; readonly upper: Float64Array;
  /** How far beyond the toe this lane's batters actually reach (measured, ≤ EARTHWORK.reach). */
  readonly reach: number;
  readonly index: SegmentIndex;
}
const _hit: LanePoint = { s: 0, offset: 0, distance: 0 };
/** Nearest centreline point within the grading reach, or null. Reuses one result object. */
export function laneNearest(lane: LaneSurface, x: number, z: number): LanePoint | null {
  const { index } = lane, c = Math.floor((x - index.minX) / CELL), r = Math.floor((z - index.minZ) / CELL);
  if (c < 0 || r < 0 || c >= index.cols || r >= index.rows) return null;
  const list = index.cells[r * index.cols + c];
  if (!list.length) return null;
  let best = Infinity, bestS = 0, bestOffset = 0;
  for (let k = 0; k < list.length; k++) {
    const i = list[k], ax = lane.x[i], az = lane.z[i], dx = lane.x[i + 1] - ax, dz = lane.z[i + 1] - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = x - ax - dx * t, pz = z - az - dz * t, d = px * px + pz * pz;
    if (d < best) { best = d; bestS = lane.s[i] + (lane.s[i + 1] - lane.s[i]) * t; bestOffset = (-dz * px + dx * pz) / Math.sqrt(l2); }
  }
  _hit.s = bestS; _hit.offset = bestOffset; _hit.distance = Math.sqrt(best);
  return _hit;
}
/** Crown height of the long section at arc length s. */
export function laneHeightAt(lane: LaneSurface, s: number): number {
  const u = Math.max(0, Math.min(lane.h.length - 1, s / lane.spacing)), i = Math.min(lane.h.length - 2, Math.floor(u)), t = u - i;
  return lane.h[i] + (lane.h[i + 1] - lane.h[i]) * t;
}
/** The graded road surface (no lift) at a distance from the centreline: level but for the crown. */
export const crowned = (lane: LaneSurface, s: number, distance: number) => laneHeightAt(lane, s) - EARTHWORK.crown * Math.min(distance, lane.half);

// ---- long section ----

/**
 * Smooth long section: minimises Σ (h − target)² + λ Σ (Δ²h)² with pins (hard), lower/upper
 * bounds and a steepest grade (`maxRise` per sample). Bounds that the fit breaks become pins, and
 * segments steeper than the limit gain a growing first-difference weight (flattening them), until
 * nothing is broken. Pentadiagonal SPD system, banded Cholesky.
 */
export function solveLongSection(target: Float64Array, lower: Float64Array, upper: Float64Array, pins: ReadonlyMap<number, number>, lambda: number, maxRise = Infinity): Float64Array {
  const n = target.length, HARD = 1e6;
  const fixed = new Map(pins), flatten = new Float64Array(Math.max(0, n - 1));
  let h = new Float64Array(n);
  for (let round = 0; round < 120; round++) {
    const d0 = new Float64Array(n), d1 = new Float64Array(n), d2 = new Float64Array(n), rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const pin = fixed.get(i);
      d0[i] = pin === undefined ? 1 : HARD; rhs[i] = pin === undefined ? target[i] : HARD * pin;
    }
    for (let k = 0; k + 2 < n; k++) {
      // (h[k] − 2h[k+1] + h[k+2])² adds λ·[1 −2 1]ᵀ[1 −2 1] to the 3×3 block at k.
      d0[k] += lambda; d0[k + 1] += 4 * lambda; d0[k + 2] += lambda;
      d1[k] += -2 * lambda; d1[k + 1] += -2 * lambda; d2[k] += lambda;
    }
    for (let k = 0; k + 1 < n; k++) if (flatten[k]) { d0[k] += flatten[k]; d0[k + 1] += flatten[k]; d1[k] -= flatten[k]; }
    h = solvePentadiagonal(d0, d1, d2, rhs);
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (fixed.has(i)) continue;
      if (lower[i] > upper[i]) { fixed.set(i, (lower[i] + upper[i]) / 2); changed = true; }
      else if (h[i] < lower[i] - 1e-4) { fixed.set(i, lower[i]); changed = true; }
      else if (h[i] > upper[i] + 1e-4) { fixed.set(i, upper[i]); changed = true; }
    }
    for (let k = 0; k + 1 < n; k++) if (Math.abs(h[k + 1] - h[k]) > maxRise * 1.0005) { flatten[k] = Math.max(20, flatten[k] * 2.5); changed = true; }
    if (!changed) break;
  }
  for (let i = 0; i < n; i++) if (!pins.has(i) && lower[i] <= upper[i]) h[i] = Math.min(upper[i], Math.max(lower[i], h[i]));
  return h;
}
/** Symmetric pentadiagonal solve: diagonal d0, first and second super-diagonals d1, d2. */
function solvePentadiagonal(d0: Float64Array, d1: Float64Array, d2: Float64Array, rhs: Float64Array): Float64Array {
  const n = d0.length, l0 = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // L[i][i-2], L[i][i-1], L[i][i] (Cholesky, bandwidth 2).
    const a2 = i >= 2 ? d2[i - 2] : 0, a1 = i >= 1 ? d1[i - 1] : 0;
    l2[i] = i >= 2 ? a2 / l0[i - 2] : 0;
    l1[i] = i >= 1 ? (a1 - (i >= 2 ? l2[i] * l1[i - 1] : 0)) / l0[i - 1] : 0;
    l0[i] = Math.sqrt(d0[i] - l1[i] * l1[i] - l2[i] * l2[i]);
  }
  const y = new Float64Array(n), x = new Float64Array(n);
  for (let i = 0; i < n; i++) y[i] = (rhs[i] - (i >= 1 ? l1[i] * y[i - 1] : 0) - (i >= 2 ? l2[i] * y[i - 2] : 0)) / l0[i];
  for (let i = n - 1; i >= 0; i--) x[i] = (y[i] - (i + 1 < n ? l1[i + 1] * x[i + 1] : 0) - (i + 2 < n ? l2[i + 2] * x[i + 2] : 0)) / l0[i];
  return x;
}
