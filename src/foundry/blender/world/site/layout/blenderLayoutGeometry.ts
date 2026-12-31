import {
Box3,
BufferAttribute,
BufferGeometry,
CylinderGeometry,
BoxGeometry,
InstancedMesh,
Material,
Matrix4,
Mesh,
Object3D,
PropertyBinding,
Quaternion,
Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import manifest from "../../../../assets/thompson-falls-v13.manifest.json";
import { canonicalNodeName } from "../../../scene/blenderScene";
import { SITE_LAYOUT,type SiteEdit,type SiteEquipment,type SiteLane } from "./site/blenderSiteData";
import { EARTHWORK,buildLaneSurface,siteGroundHeight,siteLaneSurfaces,type LaneSurface } from "../roads/blenderRoadSurface";
import { findNamed } from "./blenderLayoutGround";

/**
 * V15 site layout, applied to the unchanged V13 GLB at load (before indexing).
 *
 * The front aerial (`frontAirialWithWater.png`) is the authority for the opening view. A camera
 * fitted to the USAC process building and the upper-slope hut (sub-10 px residuals) projects the
 * photograph back onto the exported terrain; that trace places the loop road along the pad edge
 * (V11 drew it ~10 m inside, which crowded the feed store across the internal road), the feed
 * store and bag field, the silo, the white tanks and the baghouse. Every change is data in
 * `site-layout-v15.json`, mirrored for offline QA by
 * `references/thompson-falls/blender-v15/scripts/site_layout_qa.py`.
 *
 * Edits never touch the expansion (its pose is validated separately) and never remove geometry:
 * hidden nodes stay in the scene, flagged `foundrySiteHidden`, so construction never re-shows them.
 *
 * V15.1: the lanes are graded surfaces (blenderRoadSurface.ts). Their ribbons, the road graph the
 * vehicles drive, the terrain under and beside them and every object placed on the ground share
 * that one surface (`siteGroundHeight`).
 */
export type Vec3 = readonly [number, number, number];

/** Dense, evenly spaced centreline (glTF ground points). */
export function resampleLane(points: readonly (readonly number[])[], step = 1.5): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < n; j++) out.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]);
  }
  const last = points[points.length - 1];
  out.push([last[0], last[1]]);
  return out;
}

/**
 * Manifest road graph with the V15 loop road in place of V11's `Rear_Service` (same name and
 * end points: the west end and junction J1 are unchanged; only the middle follows the pad edge).
 * Vehicles and the snow tracks read this, so they drive and plough where the road is drawn: each
 * lane is its graded surface's centreline every 2 m, at the drawn ribbon's height.
 */
export interface SiteRoad { name: string; width: number; points: readonly (readonly [number, number, number])[] }
export function siteRoads(): SiteRoad[] {
  // A lane that replaces an exported road under another name (V16 Entrance_Branch replaces the V11
  // Through_Fork_Connector stub) takes it out of the graph: nothing drives or ploughs a hidden road.
  const replaced = new Set(SITE_LAYOUT.lanes.flatMap(lane => lane.replaces && lane.replaces !== `Road_${lane.name}` ? [lane.replaces] : []));
  const roads = (manifest.roads as unknown as SiteRoad[]).filter(road => !replaced.has(`Road_${road.name}`)).map(road => ({ ...road }));
  for (const surface of siteLaneSurfaces()) {
    const points: [number, number, number][] = [];
    for (let i = 0; i < surface.x.length; i += 2) points.push([surface.x[i], surface.h[i] + surface.lift, surface.z[i]]);
    const last = surface.x.length - 1;
    if (last % 2) points.push([surface.x[last], surface.h[last] + surface.lift, surface.z[last]]);
    const road = { name: surface.name, width: surface.width, points };
    const index = roads.findIndex(candidate => candidate.name === surface.name);
    if (index >= 0) roads[index] = road; else roads.push(road);
  }
  return roads;
}

export const _box = new Box3(), _center = new Vector3(), _instance = new Matrix4();
/** Instances of a GPU-instanced batch (the bulk bags are exported with EXT_mesh_gpu_instancing). */
export interface InstanceSelection { mesh: InstancedMesh; indices: number[] }
/** Instances under `within.root` whose world centre lies in the XZ box. */
export function selectEditInstances(root: Object3D, edit: SiteEdit): InstanceSelection[] {
  const within = edit.within;
  if (!within) return [];
  const parent = findNamed(root, within.root), out: InstanceSelection[] = [];
  parent?.traverse(object => {
    if (!(object instanceof InstancedMesh)) return;
    object.updateWorldMatrix(true, false);
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    const indices: number[] = [];
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, _instance);
      _box.copy(object.geometry.boundingBox!).applyMatrix4(_instance.premultiply(object.matrixWorld)).getCenter(_center);
      if (_center.x >= within.min[0] && _center.x <= within.max[0] && _center.z >= within.min[1] && _center.z <= within.max[1]) indices.push(i);
    }
    if (indices.length) out.push({ mesh: object, indices });
  });
  return out;
}
/** World change applied to selected instances (their batch keeps its own transform). */
export function transformInstances({ mesh, indices }: InstanceSelection, world: Matrix4) {
  mesh.updateWorldMatrix(true, false);
  const into = mesh.matrixWorld.clone().invert().multiply(world).multiply(mesh.matrixWorld);
  for (const i of indices) { mesh.getMatrixAt(i, _instance); mesh.setMatrixAt(i, _instance.premultiply(into)); }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox(); mesh.computeBoundingSphere();
}
/** A new batch holding copies of the selected instances, beside the source batch. */
export function cloneInstances({ mesh, indices }: InstanceSelection, id: string): InstanceSelection {
  const copy = new InstancedMesh(mesh.geometry, mesh.material, indices.length);
  indices.forEach((source, i) => { mesh.getMatrixAt(source, _instance); copy.setMatrixAt(i, _instance); });
  copy.name = `${mesh.name}_V15_${id}`;
  copy.matrix.copy(mesh.matrix); copy.matrix.decompose(copy.position, copy.quaternion, copy.scale);
  copy.matrixAutoUpdate = mesh.matrixAutoUpdate;
  copy.userData = { ...mesh.userData, foundrySiteClone: id };
  copy.castShadow = mesh.castShadow; copy.receiveShadow = mesh.receiveShadow;
  mesh.parent?.add(copy);
  copy.updateMatrixWorld(true);
  return { mesh: copy, indices: indices.map((_, i) => i) };
}
/** Nodes named in an edit, or the top-most prefixed (non-instanced) descendants of `within.root` whose world centre lies in the XZ box. */
export function selectEditNodes(root: Object3D, edit: SiteEdit): Object3D[] {
  const out: Object3D[] = [];
  for (const name of edit.nodes ?? []) { const node = findNamed(root, name); if (node) out.push(node); }
  const within = edit.within;
  if (within) {
    const parent = findNamed(root, within.root);
    const prefix = within.prefix ? PropertyBinding.sanitizeNodeName(within.prefix) : "";
    const matches = (object: Object3D) => !prefix || object.name.startsWith(prefix) || canonicalNodeName(object).startsWith(within.prefix ?? "");
    parent?.traverse(object => {
      if (object === parent || object instanceof InstancedMesh || !matches(object) || (object.parent && object.parent !== parent && matches(object.parent))) return;
      _box.setFromObject(object).getCenter(_center);
      if (_center.x >= within.min[0] && _center.x <= within.max[0] && _center.z >= within.min[1] && _center.z <= within.max[1]) out.push(object);
    });
  }
  return out;
}

/** Apply a world-space change to a node, keeping its parent; matrices are authoritative (shear is not decomposable). */
export function transformWorld(node: Object3D, world: Matrix4) {
  node.updateWorldMatrix(true, false);
  const parent = node.parent ? node.parent.matrixWorld : new Matrix4();
  const local = parent.clone().invert().multiply(world).multiply(parent).multiply(node.matrix);
  node.matrix.copy(local);
  node.matrix.decompose(node.position, node.quaternion, node.scale);
  node.matrixAutoUpdate = false;
  node.updateMatrixWorld(true);
}

export function materialNamed(root: Object3D, name: string): Material | null {
  let found: Material | null = null;
  root.traverse(object => {
    if (found || !(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material.name === name) { found = material; break; }
  });
  return found;
}

/**
 * Road ribbon on the graded surface: strip UVs like the exported roads (u along, ~33.6 m per
 * repeat; v across 0..1). Three vertices across (edge, crown, edge) every metre of the smoothed
 * centreline, so each cross-section is level but for the gravel crown and the long section is
 * the lane's own: no edge follows the ground on its own any more.
 */
export function laneGeometry(lane: SiteLane | LaneSurface): BufferGeometry {
  const surface = "h" in lane ? lane : siteLaneSurfaces().find(item => item.name === lane.name) ?? buildLaneSurface(lane);
  const { x, z, h, s, half, lift } = surface, n = x.length, positions: number[] = [], uvs: number[] = [], index: number[] = [];
  const edge = EARTHWORK.crown * half;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), length = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
    const nx = -(z[b] - z[a]) / length, nz = (x[b] - x[a]) / length;
    for (const side of [-1, 0, 1]) {
      positions.push(x[i] + nx * half * side, h[i] + lift - (side ? edge : 0), z[i] + nz * half * side);
      uvs.push(s[i] / 33.6, (side + 1) / 2);
    }
    if (i) for (const c of [0, 1]) {
      // One quad per half (previous row a, b; this row c, d), wound to face up.
      const a = 3 * (i - 1) + c, b = a + 1, d = 3 * i + c;
      index.push(a, b, d, b, d + 1, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Parabolic sag between two attachment points (span sag ≈ 1.2 % of length). */
export function catenaryPoints(a: Vector3, b: Vector3, service = false, count = 24): Vector3[] {
  const length = Math.hypot(b.x - a.x, b.z - a.z), sag = 0.012 * length + (service ? 0.15 : 0.4);
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    return new Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), a.z + (b.z - a.z) * t);
  });
}

export function equipmentGeometry(item: SiteEquipment): BufferGeometry | null {
  if (item.shape === "duct" && item.from && item.to) {
    const from = new Vector3(...(item.from as Vec3)), to = new Vector3(...(item.to as Vec3)), axis = to.clone().sub(from);
    const geometry = new CylinderGeometry(item.radius ?? .4, item.radius ?? .4, axis.length(), 16, 1);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize()));
    geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    return geometry;
  }
  if (!item.at) return null;
  const [x, , z] = item.at as Vec3, base = siteGroundHeight(x, z) + (item.lift ?? 0);
  if (item.shape === "box" && item.frame && item.size) {
    // An open steel stand: four posts under the vessel.
    const [sx, sy, sz] = item.size as Vec3, posts: BufferGeometry[] = [];
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) posts.push(new BoxGeometry(.24, sy, .24).translate(x + dx * (sx / 2 - .12), base + sy / 2, z + dz * (sz / 2 - .12)));
    return mergeGeometries(posts);
  }
  if (item.shape === "box" && item.size) { const [sx, sy, sz] = item.size as Vec3; return new BoxGeometry(sx, sy, sz).translate(x, base + sy / 2, z); }
  const radius = item.radius ?? 1, height = item.height ?? 1;
  const geometry = item.shape === "cone"
    ? new CylinderGeometry(item.flip ? radius : .25, item.flip ? .25 : radius, height, 24)
    : new CylinderGeometry(radius, radius, height, 24);
  return geometry.translate(x, base + height / 2, z);
}
