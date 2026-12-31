import { BufferAttribute, InstancedMesh, Matrix4, Mesh, Object3D, PropertyBinding, Vector3 } from "three";
import { canonicalNodeName } from "../../../scene/blenderScene";
import { exportedGroundHeight } from "./site/blenderSiteData";
import {
  EARTHWORK,
  cellKey,
  gradeGround,
  laneNearest,
  pointKey,
  refineGridCells,
  renormalise,
  siteLaneSurfaces,
  type LaneSurface,
} from "../roads/blenderRoadSurface";
import type { GroundGradeReport, SiteFootprints } from "./blenderLayout";

const sameName = (object: Object3D, name: string) => canonicalNodeName(object) === name || object.name === PropertyBinding.sanitizeNodeName(name);
export function findNamed(root: Object3D, name: string): Object3D | null {
  let found: Object3D | null = null;
  root.traverse(object => { if (!found && sameName(object, name)) found = object; });
  return found;
}

// ---- V15.1 earthworks ----

/** The exported ground meshes the lanes grade: the near terrain (a regular 2 m grid), the rock face
 * draped ~2 cm over it on the bank, and the graded yard copied 6 mm over the pad. */
export const GRADED_GROUND = { terrain: "Terrain_Valley_GradedBanks", rock: "Terrain_Cutbank_ExposedRock", yard: "Legacy_IndustrialYard_Graded" } as const;
/** Trees and shrubs whose base is this close to a road edge are cleared (inside its toe, plus a trunk). */
const VEGETATION_CLEARANCE = EARTHWORK.toe + .8;
const meshNamed = (root: Object3D, name: string) => { const node = findNamed(root, name); let mesh: Mesh | null = null; node?.traverse(child => { if (!mesh && child instanceof Mesh) mesh = child; }); return mesh as Mesh | null; };
const vegetationOf = (object: Object3D) => { for (let node: Object3D | null = object; node; node = node.parent) if (node.userData.foundryVegetation !== undefined) return true; return false; };

/**
 * Grades the exported ground to the lane surfaces, in place, before indexing: the near terrain's
 * 2 m cells along the lanes are split to 0.5 m and every vertex in reach takes `gradeGround`; the
 * rock face and the yard lie on the graded ground (under a ribbon, below it); trees
 * and shrubs on a batter are re-seated, and any standing on a road or its toe is cleared.
 */
export function gradeSiteGround(scene: Object3D, lanes: readonly LaneSurface[] = siteLaneSurfaces()): GroundGradeReport {
  const report: GroundGradeReport = { refinedCells: 0, gradedVertices: 0, overlayVertices: 0, vegetationMoved: 0, vegetationRemoved: 0 };
  scene.updateMatrixWorld(true);
  /** Distance beyond the nearest road edge, or null when no lane is within grading reach. */
  const beyondEdge = (x: number, z: number) => {
    let best: number | null = null;
    for (const lane of lanes) { const hit = laneNearest(lane, x, z); if (hit && (best === null || hit.distance - lane.half < best)) best = hit.distance - lane.half; }
    return best;
  };
  const graded = (x: number, z: number) => gradeGround(x, z, exportedGroundHeight(x, z), lanes);
  const terrain = meshNamed(scene, GRADED_GROUND.terrain);
  if (terrain) {
    const geometry = terrain.geometry, identity = terrain.matrixWorld.equals(new Matrix4());
    const memo = new Map<number, boolean>();
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const lane of lanes) for (let i = 0; i < lane.x.length; i++) {
      const pad = lane.half + EARTHWORK.toe + lane.reach + 2;
      minX = Math.min(minX, lane.x[i] - pad); maxX = Math.max(maxX, lane.x[i] + pad); minZ = Math.min(minZ, lane.z[i] - pad); maxZ = Math.max(maxZ, lane.z[i] + pad);
    }
    // A cell is split when a road edge or its toe crosses it, or the grading moves any of it.
    const wanted = (cx: number, cz: number) => {
      if (cx < minX || cx > maxX || cz < minZ || cz > maxZ) return false;
      const key = cellKey(cx - 1, cz - 1);
      let value = memo.get(key);
      if (value !== undefined) return value;
      value = false;
      if (beyondEdge(cx, cz) !== null) for (let i = -1; i <= 1 && !value; i++) for (let j = -1; j <= 1 && !value; j++) {
        const x = cx + i, z = cz + j, e = beyondEdge(x, z);
        if (e !== null && (e <= EARTHWORK.toe + .75 || Math.abs(graded(x, z) - exportedGroundHeight(x, z)) > .01)) value = true;
      }
      memo.set(key, value);
      return value;
    };
    const refined = identity ? refineGridCells(geometry, wanted, 4, 2) : new Set<number>();
    report.refinedCells = refined.size;
    const position = geometry.getAttribute("position") as BufferAttribute, moved = new Set<number>();
    const lattice = new Map<number, number>(), at = pointKey;
    const world = new Vector3(), inverse = terrain.matrixWorld.clone().invert();
    for (let v = 0; v < position.count; v++) {
      world.fromBufferAttribute(position, v).applyMatrix4(terrain.matrixWorld);
      if (beyondEdge(world.x, world.z) === null) continue;
      lattice.set(at(world.x, world.z), v);
      const y = gradeGround(world.x, world.z, world.y, lanes);
      if (Math.abs(y - world.y) < 1e-5) continue;
      world.y = y; world.applyMatrix4(inverse);
      position.setXYZ(v, world.x, world.y, world.z); moved.add(v);
    }
    // Sub-vertices on an edge shared with an unsplit cell lie on that cell's straight edge (no cracks).
    const onLattice = (value: number) => Math.abs(value / 2 - Math.round(value / 2)) < 1e-4;
    for (const v of lattice.values()) {
      const x = position.getX(v), z = position.getZ(v), ox = onLattice(x), oz = onLattice(z);
      if (ox === oz) continue;
      const along = ox ? z : x, start = Math.floor(along / 2) * 2, t = (along - start) / 2;
      const [aKey, bKey] = ox ? [at(x, start), at(x, start + 2)] : [at(start, z), at(start + 2, z)];
      const sides = ox ? [cellKey(x - 2, start), cellKey(x, start)] : [cellKey(start, z - 2), cellKey(start, z)];
      if (sides.every(side => refined.has(side))) continue;
      const a = lattice.get(aKey), b = lattice.get(bKey);
      if (a === undefined || b === undefined) continue;
      position.setY(v, position.getY(a) + (position.getY(b) - position.getY(a)) * t); moved.add(v);
    }
    report.gradedVertices = moved.size;
    position.needsUpdate = true;
    renormalise(geometry, moved);
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  }
  // Overlays: the rock face lies on the graded ground (batters, toe and under the ribbon); the yard keeps its 6 mm.
  for (const [name, rule] of [[GRADED_GROUND.rock, "rock"], [GRADED_GROUND.yard, "yard"]] as const) {
    const mesh = meshNamed(scene, name);
    if (!mesh) continue;
    const position = mesh.geometry.getAttribute("position") as BufferAttribute, world = new Vector3(), inverse = mesh.matrixWorld.clone().invert();
    let changed = 0;
    for (let v = 0; v < position.count; v++) {
      world.fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld);
      const e = beyondEdge(world.x, world.z);
      if (e === null) continue;
      const raw = exportedGroundHeight(world.x, world.z), ground = graded(world.x, world.z);
      let y = world.y;
      if (rule === "yard") y = ground + (world.y - raw);
      // The rock face lies on the graded ground wherever the grading moved it (riprap on a fill, the face
      // of a cut, and under a road a centimetre over the ground, well below the ribbon), so it keeps its
      // own outline: burying part of a ~1 m triangle would cut a saw-tooth edge along the toe.
      else if (e <= EARTHWORK.toe || Math.abs(ground - raw) > 1e-4) y = ground + Math.min(e <= 0 ? .012 : .1, Math.max(.005, world.y - raw));
      if (Math.abs(y - world.y) < 1e-5) continue;
      world.y = y; world.applyMatrix4(inverse); position.setXYZ(v, world.x, world.y, world.z); changed++;
    }
    if (changed) { position.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere(); }
    report.overlayVertices += changed;
  }
  // Vegetation batches (shrubs and exported trees): re-seat on a batter, clear from a road and its toe.
  const instance = new Matrix4(), worldMatrix = new Matrix4(), lift = new Matrix4(), base = new Vector3();
  scene.traverse(object => {
    if (!(object instanceof InstancedMesh) || !vegetationOf(object)) return;
    const inverse = object.matrixWorld.clone().invert();
    let write = 0, touched = false;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, instance);
      worldMatrix.multiplyMatrices(object.matrixWorld, instance);
      base.setFromMatrixPosition(worldMatrix);
      const e = beyondEdge(base.x, base.z);
      if (e !== null && e <= VEGETATION_CLEARANCE) { report.vegetationRemoved++; touched = true; continue; }
      if (e !== null) {
        const delta = graded(base.x, base.z) - exportedGroundHeight(base.x, base.z);
        if (Math.abs(delta) > .005) {
          instance.copy(inverse).multiply(lift.makeTranslation(0, delta, 0)).multiply(worldMatrix);
          report.vegetationMoved++; touched = true;
        }
      }
      if (write !== i || touched) {
        object.setMatrixAt(write, instance);
        if (object.instanceColor) { const color = object.instanceColor.array, k = 3 * write, j = 3 * i; color[k] = color[j]; color[k + 1] = color[j + 1]; color[k + 2] = color[j + 2]; }
      }
      write++;
    }
    if (!touched) return;
    object.count = write;
    object.instanceMatrix.needsUpdate = true;
    if (object.instanceColor) object.instanceColor.needsUpdate = true;
    object.computeBoundingBox(); object.computeBoundingSphere();
  });
  return report;
}

// ---- baked occlusion repair ----

function inside(x: number, z: number, polygon: readonly (readonly number[])[]): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[j], [bx, bz] = polygon[i];
    if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) hit = !hit;
  }
  return hit;
}
function edgeDistance(x: number, z: number, polygon: readonly (readonly number[])[]): number {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[j], [bx, bz] = polygon[i], ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - (ax + ex * t), z - (az + ez * t)));
  }
  return best;
}
/** Signed distance to a polygon in metres: negative inside. */
export function signedDistance(x: number, z: number, polygon: readonly (readonly number[])[]): number {
  const d = edgeDistance(x, z, polygon);
  return inside(x, z, polygon) ? -d : d;
}
export const OCCLUSION_REPAIR = {
  /** The bake's contact darkening reaches ~4 m past a wall. */
  vacatedMargin: 4.5,
  /** Open-ground level sampled from a ring just outside the vacated area. */
  ringFrom: 5.5, ringTo: 9,
  /** Contact occlusion added around moved/added objects: value at the wall, fall-off distance. */
  contact: 0.62, contactReach: 3.6,
} as const;
/**
 * Repairs the near-ground occlusion map (single channel in R, UV u = (x + 184) / 344, v = (z + 168) / 288)
 * for the V15 edits: vacated areas take the open-ground level of their surroundings, and moved or added
 * objects gain contact occlusion. Pure (a typed array in, a typed array out) so it is testable.
 */
export function repairOcclusion(data: Uint8ClampedArray, width: number, height: number, footprints: SiteFootprints): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data);
  const metresX = 344 / width, metresZ = 288 / height;
  const pixel = (x: number, z: number) => [Math.round((x + 184) / metresX), Math.round((z + 168) / metresZ)] as const;
  const world = (column: number, row: number) => [column * metresX - 184, row * metresZ - 168] as const;
  const bounds = (polygon: readonly (readonly number[])[], margin: number) => {
    const xs = polygon.map(p => p[0]), zs = polygon.map(p => p[1]);
    const [c0, r0] = pixel(Math.min(...xs) - margin, Math.min(...zs) - margin), [c1, r1] = pixel(Math.max(...xs) + margin, Math.max(...zs) + margin);
    return [Math.max(0, c0), Math.max(0, r0), Math.min(width - 1, c1), Math.min(height - 1, r1)] as const;
  };
  for (const polygon of footprints.vacated) {
    const { vacatedMargin, ringFrom, ringTo } = OCCLUSION_REPAIR;
    const [c0, r0, c1, r1] = bounds(polygon, ringTo);
    const ring: number[] = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const [x, z] = world(c, r), d = signedDistance(x, z, polygon);
      if (d >= ringFrom && d <= ringTo) ring.push(data[(r * width + c) * 4]);
    }
    if (!ring.length) continue;
    ring.sort((a, b) => a - b);
    const open = ring[Math.floor(ring.length * .7)];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const [x, z] = world(c, r), d = signedDistance(x, z, polygon);
      if (d > vacatedMargin) continue;
      const w = d <= 0 ? 1 : 1 - d / vacatedMargin, k = (r * width + c) * 4, value = Math.max(out[k], out[k] + (open - out[k]) * w * w * (3 - 2 * w));
      out[k] = out[k + 1] = out[k + 2] = value;
    }
  }
  for (const polygon of footprints.occupied) {
    const { contact, contactReach } = OCCLUSION_REPAIR;
    const [c0, r0, c1, r1] = bounds(polygon, contactReach);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const [x, z] = world(c, r), d = signedDistance(x, z, polygon);
      if (d > contactReach) continue;
      const t = d <= 0 ? 0 : d / contactReach, factor = contact + (1 - contact) * t * t, k = (r * width + c) * 4;
      out[k] = out[k + 1] = out[k + 2] = Math.min(out[k], out[k] * factor);
    }
  }
  return out;
}
