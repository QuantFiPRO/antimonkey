/**
 * V15 backdrop forest. V11 exported ~110 trees/ha around the plant but only ~45/ha at 500-800 m
 * and ~11/ha beyond, so from the opening view the mountainside above the plant read as grey baked
 * ground with scattered trees, where the photograph shows closed dark conifer forest. This adds
 * far-detail conifers into canopy gaps out to `FOREST_FILL.outerMetres`, deterministically:
 * - never inside the plant's own clearing (inner radius), on water/valley floor, cliffs or roads;
 * - inside 520 m a gap is only filled where forest already stands within `clearingMetres`
 *   (real clearings, cut banks and corridors stay open);
 * - spacing never drops below `minSpacing` from any tree.
 * Pure: plain arrays in, plain arrays out (no three.js), so it is tested and reused offline.
 */
export const FOREST_FILL = {
  centre: [-6, -54] as const,
  innerMetres: 150,
  nearMetres: 520,
  outerMetres: 1050,
  grid: 7.5,
  minSpacing: 5.2,
  clearingMetres: 24,
  /** Below the creek bottom nothing is planted (the creek bed itself). */
  minHeight: -14,
  /** Rock faces steeper than this (rise/run) stay open. */
  maxSlope: 1.25,
  acceptance: 0.82,
} as const;

/** Heights rasterised from the terrain meshes (glTF metres); NaN where no terrain exists. */
export interface HeightGrid { originX: number; originZ: number; step: number; columns: number; rows: number; heights: Float32Array }

export function createHeightGrid(minX: number, minZ: number, maxX: number, maxZ: number, step: number): HeightGrid {
  const columns = Math.ceil((maxX - minX) / step) + 1, rows = Math.ceil((maxZ - minZ) / step) + 1;
  return { originX: minX, originZ: minZ, step, columns, rows, heights: new Float32Array(columns * rows).fill(Number.NaN) };
}
/**
 * Rasterises world-space triangles (positions: xyz triplets, index: vertex indices) into the grid by
 * barycentric interpolation. Later calls overwrite earlier ones (draw the coarse ridge mesh first,
 * then the detailed valley terrain).
 */
export function rasterTriangles(grid: HeightGrid, positions: ArrayLike<number>, index: ArrayLike<number> | null) {
  const count = index ? index.length : positions.length / 3;
  const { originX, originZ, step, columns, rows, heights } = grid;
  for (let t = 0; t + 2 < count; t += 3) {
    const a = (index ? index[t] : t) * 3, b = (index ? index[t + 1] : t + 1) * 3, c = (index ? index[t + 2] : t + 2) * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2], bx = positions[b], by = positions[b + 1], bz = positions[b + 2], cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-9) continue;
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - originX) / step)), c1 = Math.min(columns - 1, Math.ceil((Math.max(ax, bx, cx) - originX) / step));
    const r0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - originZ) / step)), r1 = Math.min(rows - 1, Math.ceil((Math.max(az, bz, cz) - originZ) / step));
    for (let r = r0; r <= r1; r++) {
      const z = originZ + r * step;
      for (let col = c0; col <= c1; col++) {
        const x = originX + col * step;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        heights[r * columns + col] = l1 * ay + l2 * by + l3 * cy;
      }
    }
  }
}
export function sampleHeight(grid: HeightGrid, x: number, z: number): number {
  const fx = (x - grid.originX) / grid.step, fz = (z - grid.originZ) / grid.step;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= grid.columns - 1 || iz >= grid.rows - 1) return Number.NaN;
  const tx = fx - ix, tz = fz - iz, h = grid.heights, w = grid.columns;
  const a = h[iz * w + ix], b = h[iz * w + ix + 1], c = h[(iz + 1) * w + ix], d = h[(iz + 1) * w + ix + 1];
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

/** Integer hash -> [0, 1). */
export function hash01(a: number, b: number, salt = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

class PointGrid {
  private cells = new Map<number, number[]>();
  private cell: number;
  readonly xs: number[] = []; readonly zs: number[] = [];
  constructor(cell: number) { this.cell = cell; }
  private key(cx: number, cz: number) { return (cx + 8192) * 16384 + (cz + 8192); }
  add(x: number, z: number) {
    const i = this.xs.length; this.xs.push(x); this.zs.push(z);
    const key = this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)), list = this.cells.get(key);
    if (list) list.push(i); else this.cells.set(key, [i]);
  }
  /** Whether any point lies within `radius`. */
  any(x: number, z: number, radius: number): boolean {
    const reach = Math.ceil(radius / this.cell), cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell), r2 = radius * radius;
    for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) {
      const list = this.cells.get(this.key(cx + dx, cz + dz));
      if (list) for (const j of list) { const ex = this.xs[j] - x, ez = this.zs[j] - z; if (ex * ex + ez * ez < r2) return true; }
    }
    return false;
  }
}

export interface FillTree { x: number; y: number; z: number; yaw: number; pick: number }
/**
 * Candidate gap trees. `existing` are ground positions [x, z] of exported trees; `blocked(x, z)` rejects
 * roads/structures. `pick` in [0, 1) lets the caller choose a variant/scale from its exported population.
 */
export function fillForestGaps(existing: readonly (readonly number[])[], grid: HeightGrid, blocked: (x: number, z: number) => boolean = () => false, options = FOREST_FILL): FillTree[] {
  const points = new PointGrid(8);
  for (const [x, z] of existing) points.add(x, z);
  const exported = new PointGrid(8);
  for (const [x, z] of existing) exported.add(x, z);
  const out: FillTree[] = [];
  const [cx, cz] = options.centre, step = options.grid, reach = Math.ceil(options.outerMetres / step);
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
    const x = cx + (i + hash01(i, j, 1) * .9 - .45) * step, z = cz + (j + hash01(i, j, 2) * .9 - .45) * step;
    const distance = Math.hypot(x - cx, z - cz);
    if (distance < options.innerMetres || distance > options.outerMetres) continue;
    if (hash01(i, j, 3) > options.acceptance) continue;
    const y = sampleHeight(grid, x, z);
    if (!Number.isFinite(y) || y < options.minHeight) continue;
    const s = grid.step, gx = sampleHeight(grid, x + s, z) - sampleHeight(grid, x - s, z), gz = sampleHeight(grid, x, z + s) - sampleHeight(grid, x, z - s);
    if (!(Math.hypot(gx, gz) / (2 * s) <= options.maxSlope)) continue;
    if (points.any(x, z, options.minSpacing)) continue;
    if (distance < options.nearMetres && !exported.any(x, z, options.clearingMetres)) continue;
    if (blocked(x, z)) continue;
    points.add(x, z);
    out.push({ x, y, z, yaw: hash01(i, j, 4) * Math.PI * 2, pick: hash01(i, j, 5) });
  }
  return out;
}

/** Distance from a ground point to a polyline (for road corridors). */
export function polylineDistance(x: number, z: number, points: readonly (readonly number[])[]): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - (ax + ex * t), z - (az + ez * t)));
  }
  return best;
}
