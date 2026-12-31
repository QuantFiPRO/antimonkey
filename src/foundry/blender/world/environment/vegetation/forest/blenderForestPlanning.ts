import {
BufferGeometry,
Frustum,
Group,
InstancedBufferAttribute,
InstancedMesh,
Matrix4,
Mesh,
Sphere,
Vector3,
type Camera,
type Material,
type Object3D,
} from "three";
import manifest from "../../../../../assets/thompson-falls-v13.manifest.json";
import { createHeightGrid,fillForestGaps,polylineDistance,rasterTriangles,type FillTree } from "./blenderForestFill";
import { siteRoads } from "../../../site/layout/blenderLayout";

export type TreeLod = "near" | "mid" | "far";
export const TREE_LODS: readonly TreeLod[] = ["near", "mid", "far"];
/**
 * Camera-distance LOD. The chosen photograph camera stands ~430 m from the plant, looking
 * through trees 150–400 m away; V12 swapped those to 4-card impostors at export time and the
 * forest in front of the plant lost its needles. Orbiting puts a different forest in front,
 * so the choice is made at runtime, per instance, inside the view frustum only.
 */
export const FOREST_LOD = { nearMetres: 150, midMetres: 520, maxNear: 160, maxMid: 3200, refreshMetres: 6, refreshRadians: 0.035, facilityMetres: 25 } as const;
const STAND_RADIUS = 9;

export interface LodSource { lod: TreeLod; variant: number; parts: { geometry: BufferGeometry; material: Material }[]; crown: { base: number; height: number; radius: number } }
export interface ForestTree {
  matrix: Matrix4; position: Vector3; radius: number; variant: number; density: number; source: TreeLod;
  /** Within `facilityMetres` of a building: framed with the plant, so drawn at full detail in range. */
  facility?: boolean;
  /** V15 backdrop gap tree (not in the export). */
  filled?: boolean;
}

type Footprint = readonly (readonly number[])[];
/** Static building outlines (walls, or trim where a building has no wall record), glTF XZ, from the asset manifest. */
const BUILDING_FOOTPRINTS: Footprint[] = (manifest.obstacles as { name: string; phase: string; footprint: number[][] }[])
  .filter(item => item.phase === "static" && /_(Walls|Trim)$/.test(item.name)).map(item => item.footprint);
/** Distance from a ground point to a footprint (0 inside). */
export function footprintDistance(x: number, z: number, footprint: Footprint): number {
  let inside = false, best = Infinity;
  for (let i = 0, j = footprint.length - 1; i < footprint.length; j = i++) {
    const [ax, az] = footprint[j], [bx, bz] = footprint[i];
    if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) inside = !inside;
    const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - (ax + ex * t), z - (az + ez * t)));
  }
  return inside ? 0 : best;
}
const footprintBoxes = new WeakMap<Footprint, readonly [number, number, number, number]>();
function footprintBox(footprint: Footprint) {
  let box = footprintBoxes.get(footprint);
  if (!box) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of footprint) { minX = Math.min(minX, px); maxX = Math.max(maxX, px); minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz); }
    box = [minX, maxX, minZ, maxZ]; footprintBoxes.set(footprint, box);
  }
  return box;
}
export function nearBuilding(x: number, z: number, radius: number = FOREST_LOD.facilityMetres, footprints: readonly Footprint[] = BUILDING_FOOTPRINTS): boolean {
  return footprints.some(footprint => {
    // Cheap reject before the exact distance: most of the 15k trees are far from every building.
    const [minX, maxX, minZ, maxZ] = footprintBox(footprint);
    return x > minX - radius && x < maxX + radius && z > minZ - radius && z < maxZ + radius && footprintDistance(x, z, footprint) < radius;
  });
}
export interface ForestSet { lod: TreeLod; variant: number; meshes: InstancedMesh[]; forest: InstancedBufferAttribute[] }
export interface Forest {
  root: Group;
  trees: ForestTree[];
  sets: ForestSet[];
  casters: InstancedMesh[];
  shrubs: InstancedMesh[];
  /** Individually built trees (the landmark pine), drawn at full detail in every view. */
  heroes: InstancedMesh[];
  /** Instances per LOD after the latest update. */
  counts: Record<TreeLod, number>;
  /** Instance matrix for a tree drawn with a given LOD mesh. */
  drawn: (tree: ForestTree, lod: TreeLod) => Matrix4;
  /** Per LOD, every tree's drawn matrix (16 floats each), precomputed at load. */
  lodMatrices: Float32Array[];
  /** Tree indices per variant. */
  byVariant: Map<number, Uint32Array>;
}

export function metadata(object: Object3D, key: string): unknown {
  for (let current: Object3D | null = object; current; current = current.parent) if (current.userData[key] !== undefined) return current.userData[key];
  return undefined;
}
export const variantOf = (object: Object3D) => metadata(object, "foundryTreeVariant") as number | undefined;

/** Uniform grid over tree positions (integer keys, no per-lookup allocation). */
export class StandGrid {
  private cells = new Map<number, number[]>();
  constructor(private xs: Float64Array, private zs: Float64Array, private cell = STAND_RADIUS) {
    for (let i = 0; i < xs.length; i++) {
      const key = this.key(Math.floor(xs[i] / cell), Math.floor(zs[i] / cell));
      const list = this.cells.get(key);
      if (list) list.push(i); else this.cells.set(key, [i]);
    }
  }
  private key(cx: number, cz: number) { return (cx + 4096) * 8192 + (cz + 4096); }
  /** Trees within the stand radius of (x, z), excluding index `self`. */
  count(x: number, z: number, self = -1, radius = STAND_RADIUS): number {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell), r2 = radius * radius;
    let count = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const list = this.cells.get(this.key(cx + dx, cz + dz));
      if (!list) continue;
      for (const j of list) { if (j === self) continue; const ex = this.xs[j] - x, ez = this.zs[j] - z; if (ex * ex + ez * ez < r2) count++; }
    }
    return count;
  }
}
export const densityOf = (neighbours: number) => Math.min(1, Math.max(0, (neighbours - 1) / 7));

/** Pure LOD choice for one camera, used by the scene and by tests. */
export function chooseTreeLods(trees: readonly ForestTree[], camera: Camera): Uint8Array {
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld), sphere = new Sphere();
  const candidates: { index: number; distance: number }[] = [];
  const out = new Uint8Array(trees.length).fill(2);
  for (let index = 0; index < trees.length; index++) {
    const tree = trees[index], distance = tree.position.distanceTo(eye);
    if (distance > FOREST_LOD.midMetres) continue;
    sphere.center.copy(tree.position); sphere.radius = tree.radius * 1.3;
    if (!frustum.intersectsSphere(sphere)) continue;
    candidates.push({ index, distance });
  }
  candidates.sort((a, b) => a.distance - b.distance);
  // Trees beside the buildings are seen at the plant's scale through the long lens: full
  // detail whenever they are in range (about 50 trees), ahead of the distance rule's budget.
  let near = 0;
  for (const { index } of candidates) if (trees[index].facility && near < FOREST_LOD.maxNear) { out[index] = 0; near++; }
  candidates.forEach(({ index, distance }, order) => {
    if (out[index] === 0 || order >= FOREST_LOD.maxMid) return;
    if (distance < FOREST_LOD.nearMetres && near < FOREST_LOD.maxNear) { out[index] = 0; near++; } else out[index] = 1;
  });
  return out;
}

const TERRAIN_MESHES = ["Terrain_Distant_Montana_Ridges", "Terrain_Valley_GradedBanks"] as const;
/** Exported photographic clearances (glTF XZ polygons) stay open. */
const CLEARANCES = (manifest.vegetation.clearancePolygons as { polygon: number[][] }[]).map(item => item.polygon);
function insidePolygon(x: number, z: number, polygon: readonly (readonly number[])[]) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[j], [bx, bz] = polygon[i];
    if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) hit = !hit;
  }
  return hit;
}
/** Gap trees as forest entries drawn from the far-detail source, sized like the exported far trees. */
export function fillTrees(scene: Object3D, raw: readonly { matrix: Matrix4; variant: number; lod: TreeLod }[], sources: ReadonlyMap<string, LodSource>): ForestTree[] {
  const grid = createHeightGrid(manifest.bounds.min[0], manifest.bounds.min[2], manifest.bounds.max[0], manifest.bounds.max[2], 4);
  let terrains = 0;
  for (const name of TERRAIN_MESHES) {
    let mesh: Mesh | null = null;
    scene.traverse(object => { if (!mesh && object instanceof Mesh && (object.name === name || object.userData.name === name)) mesh = object; });
    const found = mesh as Mesh | null;
    if (!found) continue;
    found.updateWorldMatrix(true, false);
    const position = found.geometry.getAttribute("position"), world = new Float32Array(position.count * 3), v = new Vector3();
    for (let i = 0; i < position.count; i++) { v.fromBufferAttribute(position, i).applyMatrix4(found.matrixWorld); world[i * 3] = v.x; world[i * 3 + 1] = v.y; world[i * 3 + 2] = v.z; }
    rasterTriangles(grid, world, found.geometry.index?.array ?? null);
    terrains++;
  }
  if (!terrains) return [];
  const farSources = [...sources.values()].filter(source => source.lod === "far").sort((a, b) => a.variant - b.variant);
  const population = new Map<number, number[]>();
  const scale = new Vector3(), base = new Vector3();
  for (const item of raw) if (item.lod === "far") { const list = population.get(item.variant) ?? []; list.push(scale.setFromMatrixScale(item.matrix).y); population.set(item.variant, list); }
  if (!farSources.length || !population.size) return [];
  const existing = raw.map(item => { base.setFromMatrixPosition(item.matrix); return [base.x, base.z]; });
  const roads = siteRoads().map(road => ({ half: road.width / 2 + 4, points: road.points.map(([x, , z]) => [x, z]) }));
  const blocked = (x: number, z: number) => nearBuilding(x, z, 6) || CLEARANCES.some(polygon => insidePolygon(x, z, polygon))
    || roads.some(road => polylineDistance(x, z, road.points) < road.half);
  return fillForestGaps(existing, grid, blocked).flatMap((tree: FillTree) => {
    const slot = tree.pick * farSources.length, source = farSources[Math.min(farSources.length - 1, Math.floor(slot))], sizes = population.get(source.variant);
    if (!sizes?.length) return [];
    const size = sizes[Math.min(sizes.length - 1, Math.floor((slot % 1) * sizes.length))];
    // Sink slightly: the 4 m height grid is exact on terrain vertices but chords between them.
    const matrix = new Matrix4().makeTranslation(tree.x, tree.y - .5, tree.z).multiply(new Matrix4().makeRotationY(tree.yaw)).multiply(new Matrix4().makeScale(size, size, size));
    const crown = source.crown;
    return [{ matrix, position: new Vector3(tree.x, tree.y - .5 + crown.height * size * .5, tree.z), radius: Math.max(crown.height * size * .5, crown.radius * size), variant: source.variant, density: 0, source: "far" as TreeLod, filled: true }];
  });
}
