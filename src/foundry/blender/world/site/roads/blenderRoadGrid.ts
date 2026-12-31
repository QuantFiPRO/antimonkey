import { BufferAttribute,type BufferGeometry,type TypedArray } from "three";

// ---- terrain refinement ----

/**
 * Splits whole 2 m cells of the regular near-terrain grid into `divisions`² sub-cells (0.5 m by
 * default), so a road edge and its batters can be sharp. Sub-vertices interpolate every attribute
 * on the parent cell's own two triangles (the surface is unchanged until graded); corners and
 * shared edges are reused, and sub-cells keep the parent's diagonal and winding. Returns the keys
 * (`cellKey`) of the refined cells. Geometry with draw groups is left alone.
 */
export const cellKey = (cx: number, cz: number) => (Math.round(cx) + 2048) * 8192 + Math.round(cz) + 2048;
/** Millimetre lattice key of a ground point (exact in a double for |x|, |z| < 500 m). */
export const pointKey = (x: number, z: number) => (Math.round(x * 1000) + 500000) * 1048576 + Math.round(z * 1000) + 500000;
export function refineGridCells(geometry: BufferGeometry, wanted: (cx: number, cz: number) => boolean, divisions = 4, step = 2): Set<number> {
  const refined = new Set<number>(), index = geometry.index, position = geometry.getAttribute("position");
  if (!index || geometry.groups.length > 1) return refined;
  const on = (v: number) => Math.abs(v / step - Math.round(v / step)) < 1e-3;
  const cells = new Map<number, { x0: number; z0: number; triangles: number[] }>();
  for (let t = 0; t < index.count; t += 3) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, grid = true;
    for (let k = 0; k < 3; k++) {
      const v = index.getX(t + k), px = position.getX(v), pz = position.getZ(v);
      if (!on(px) || !on(pz)) grid = false;
      minX = Math.min(minX, px); maxX = Math.max(maxX, px); minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz);
    }
    if (!grid || Math.abs(maxX - minX - step) > 1e-3 || Math.abs(maxZ - minZ - step) > 1e-3 || !wanted(minX + step / 2, minZ + step / 2)) continue;
    const key = cellKey(minX, minZ), cell = cells.get(key) ?? { x0: Math.round(minX), z0: Math.round(minZ), triangles: [] };
    cell.triangles.push(t); cells.set(key, cell);
  }
  const names = Object.keys(geometry.attributes), sources = names.map(name => geometry.getAttribute(name) as BufferAttribute);
  const appended: number[][] = names.map(() => []);
  let count = position.count;
  const shared = new Map<number, number>(), drop = new Set<number>(), added: number[] = [];
  const vertexAt = pointKey;
  for (const [key, { x0, z0, triangles }] of cells) {
    if (triangles.length !== 2) continue;
    const corner = new Map<number, number>(), counts = new Map<number, number>();
    for (const t of triangles) for (let k = 0; k < 3; k++) {
      const v = index.getX(t + k);
      corner.set(vertexAt(position.getX(v), position.getZ(v)), v); counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    if (corner.size !== 4) continue;
    const v00 = corner.get(vertexAt(x0, z0)), v10 = corner.get(vertexAt(x0 + step, z0)), v01 = corner.get(vertexAt(x0, z0 + step)), v11 = corner.get(vertexAt(x0 + step, z0 + step));
    if (v00 === undefined || v10 === undefined || v01 === undefined || v11 === undefined) continue;
    // The diagonal is the edge both triangles share (each of its vertices appears twice).
    const mainDiagonal = counts.get(v00) === 2 && counts.get(v11) === 2;
    const t0 = triangles[0], a = index.getX(t0), b = index.getX(t0 + 1), c = index.getX(t0 + 2);
    const winding = Math.sign((position.getX(b) - position.getX(a)) * (position.getZ(c) - position.getZ(a)) - (position.getZ(b) - position.getZ(a)) * (position.getX(c) - position.getX(a)));
    // Triangle containing (u, v) in the unit cell, as corner vertex indices with barycentric weights.
    const weights = (u: number, v: number): [number, number, number, number, number, number] => mainDiagonal
      ? (u >= v ? [v00, v10, v11, 1 - u, u - v, v] : [v00, v11, v01, 1 - v, u, v - u])
      : (u + v <= 1 ? [v00, v10, v01, 1 - u - v, u, v] : [v10, v11, v01, 1 - v, u + v - 1, 1 - u]);
    const grid: number[][] = [];
    for (let i = 0; i <= divisions; i++) {
      grid.push([]);
      for (let j = 0; j <= divisions; j++) {
        const u = i / divisions, v = j / divisions, x = x0 + u * step, z = z0 + v * step;
        if ((i === 0 || i === divisions) && (j === 0 || j === divisions)) { grid[i].push(i ? (j ? v11 : v10) : (j ? v01 : v00)); continue; }
        const id = vertexAt(x, z), existing = shared.get(id);
        if (existing !== undefined) { grid[i].push(existing); continue; }
        const [p, q, r, wp, wq, wr] = weights(u, v);
        sources.forEach((source, n) => {
          for (let k = 0; k < source.itemSize; k++) appended[n].push(source.getComponent(p, k) * wp + source.getComponent(q, k) * wq + source.getComponent(r, k) * wr);
        });
        // Exact lattice position (interpolation would only add rounding).
        const pn = names.indexOf("position"), base = appended[pn].length - 3;
        appended[pn][base] = x; appended[pn][base + 2] = z;
        shared.set(id, count); grid[i].push(count++);
      }
    }
    for (let i = 0; i < divisions; i++) for (let j = 0; j < divisions; j++) {
      const q00 = grid[i][j], q10 = grid[i + 1][j], q01 = grid[i][j + 1], q11 = grid[i + 1][j + 1];
      const tris = mainDiagonal ? [[q00, q10, q11], [q00, q11, q01]] : [[q00, q10, q01], [q10, q11, q01]];
      // Every sub-triangle above has a positive x/z orientation; flip them where the parent's is negative.
      for (const [p, q, r] of tris) added.push(...(winding > 0 ? [p, q, r] : [p, r, q]));
    }
    for (const t of triangles) drop.add(t);
    refined.add(key);
  }
  if (!refined.size) return refined;
  sources.forEach((source, n) => {
    const Typed = (source.array).constructor as new (length: number) => TypedArray;
    const array = new Typed((source.count + appended[n].length / source.itemSize) * source.itemSize);
    array.set(source.array);
    const integer = !(array instanceof Float32Array || array instanceof Float64Array);
    for (let k = 0; k < appended[n].length; k++) {
      const value = appended[n][k];
      array[source.array.length + k] = integer && !source.normalized ? Math.round(value) : value;
    }
    // Normalised integer attributes read and write through getComponent's denormalisation.
    const attribute = new BufferAttribute(array, source.itemSize, source.normalized);
    if (integer && source.normalized) for (let v = source.count; v < attribute.count; v++) for (let k = 0; k < source.itemSize; k++) attribute.setComponent(v, k, appended[n][(v - source.count) * source.itemSize + k]);
    attribute.name = source.name;
    geometry.setAttribute(names[n], attribute);
  });
  const kept: number[] = [];
  for (let t = 0; t < index.count; t += 3) if (!drop.has(t)) kept.push(index.getX(t), index.getX(t + 1), index.getX(t + 2));
  kept.push(...added);
  geometry.setIndex(count > 65535 ? new BufferAttribute(Uint32Array.from(kept), 1) : new BufferAttribute(Uint16Array.from(kept), 1));
  if (geometry.groups.length === 1) geometry.groups[0].count = kept.length;
  return refined;
}

/** Area-weighted vertex normals, rewritten only for the given vertices (their neighbours keep theirs). */
export function renormalise(geometry: BufferGeometry, vertices: ReadonlySet<number>) {
  const index = geometry.index, position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
  if (!index || !normal || !vertices.size) return;
  const sum = new Map<number, [number, number, number]>();
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
    if (!vertices.has(a) && !vertices.has(b) && !vertices.has(c)) continue;
    const ax = position.getX(a), ay = position.getY(a), az = position.getZ(a);
    const ux = position.getX(b) - ax, uy = position.getY(b) - ay, uz = position.getZ(b) - az, vx = position.getX(c) - ax, vy = position.getY(c) - ay, vz = position.getZ(c) - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) if (vertices.has(v)) { const acc = sum.get(v) ?? [0, 0, 0]; acc[0] += nx; acc[1] += ny; acc[2] += nz; sum.set(v, acc); }
  }
  for (const [v, [x, y, z]] of sum) { const l = Math.hypot(x, y, z) || 1; normal.setXYZ(v, x / l, y / l, z / l); }
  normal.needsUpdate = true;
}
