import { Box3, InstancedMesh, Material, Mesh, Object3D, Raycaster, Texture, Vector3, type Group, type Intersection, type Ray } from "three";
import type { ConstructionState } from "../../operations/construction/construction";
import { ZONES, type FoundrySelection, type ZoneId } from "../../procedural/terrain/layout/layout";

export const EXPANSION_V11 = { position: [-100.9, 3.8, 5.8], yaw: -52.3 * Math.PI / 180 } as const;
export type BlenderPhase = "static" | "foundation" | "steel" | "enclosure" | "roof" | "equipment" | "temporary" | "reinforcement";
/** Which building a roof belongs to (V13 export). Only roofs over an illustrated interior open. */
export type RoofScope = "expansion" | "legacy-process" | "legacy";
export type CutawayScopes = ReadonlySet<RoofScope>;
export const NO_CUTAWAY: CutawayScopes = new Set();
export interface BlenderMetadata {
  foundryPhase?: BlenderPhase;
  foundryRoof?: boolean;
  foundryRoofScope?: RoofScope;
  foundryZone?: ZoneId;
  foundryRevealIndex?: number;
  foundryRevealCount?: number;
  foundryIllustrativeReplacement?: boolean;
  /** Hidden by the V15 site layout (blenderLayout.ts): never re-shown by construction. */
  foundrySiteHidden?: boolean;
  foundryCastShadow?: boolean;
}
export interface BlenderSceneIndex {
  objects: Object3D[];
  roofs: Object3D[];
  zones: Map<ZoneId, Object3D[]>;
  materials: Set<Material>;
  pickBlockers: Mesh[];
  bounds: Box3;
}

/** Blender Z-up to glTF Y-up, for tests/exported metadata only. The imported
 * scene is already converted. Never apply this transform to the runtime root. */
export function blenderToGltf([x, y, z]: readonly number[]): [number, number, number] { return [x, z, -y]; }
export function canonicalNodeName(node: Object3D): string { return typeof node.userData.name === "string" ? node.userData.name : node.name; }
export function semanticZone(node: Object3D | null): ZoneId | null {
  for (let current = node; current; current = current.parent) {
    const zone = current.userData.foundryZone as string | undefined;
    if (zone && Object.prototype.hasOwnProperty.call(ZONES, zone)) return zone as ZoneId;
  }
  return null;
}
export function selectionFromNode(node: Object3D | null): FoundrySelection {
  const zone = semanticZone(node);
  if (!zone || !node) return null;
  let building = node;
  while (building.parent && semanticZone(building.parent) === zone) building = building.parent;
  // All construction phase roots belong to one physical expansion building.
  const objectId = zone === "smelting" ? "EXPANSION_51x36_5m_APPROX" : canonicalNodeName(building) || building.uuid;
  return { kind: "zone", id: zone, objectId };
}
export function isVisibleNode(node: Object3D): boolean {
  for (let current: Object3D | null = node; current; current = current.parent) if (!current.visible) return false;
  return true;
}

/** Only a committed click tests the non-instanced terrain/road/pond surfaces.
 * They remain excluded from pointer-move hit testing, and the 17k vegetation
 * instances are never scanned. A nearer solid surface cannot select through it. */
export function pickBlenderSelection(hits: readonly { object: Object3D; distance: number }[], ray: Ray, blockers: readonly Mesh[]): FoundrySelection {
  let nearest: typeof hits[number] | undefined;
  for (const hit of hits) if (isVisibleNode(hit.object) && selectionFromNode(hit.object) && (!nearest || hit.distance < nearest.distance)) nearest = hit;
  if (!nearest) return null;
  const raycaster = new Raycaster(ray.origin, ray.direction, 0, Math.max(0, nearest.distance - 1e-4));
  const blocked: Intersection[] = [];
  for (const mesh of blockers) {
    if (!isVisibleNode(mesh)) continue;
    // Deliberately bypass the disabled hover raycast on these static surfaces.
    Mesh.prototype.raycast.call(mesh, raycaster, blocked);
    if (blocked.length) return null;
  }
  return selectionFromNode(nearest.object);
}

/** Aggregate only currently visible geometry, never an EMPTY/group's hidden
 * future descendants. Construction seeking and roof changes call this again. */
export function visibleBuildingBounds(index: Pick<BlenderSceneIndex, "zones">, selected: FoundrySelection): Box3 | null {
  if (selected?.kind !== "zone") return null;
  const bounds = new Box3(), world = new Box3();
  for (const object of index.zones.get(selected.id) ?? []) {
    if (!(object instanceof Mesh) || !isVisibleNode(object)) continue;
    const candidate = selectionFromNode(object);
    if (selected.objectId && (candidate?.kind !== "zone" || candidate.objectId !== selected.objectId)) continue;
    let local: Box3 | null;
    if (object instanceof InstancedMesh) { if (!object.boundingBox) object.computeBoundingBox(); local = object.boundingBox; }
    else { if (!object.geometry.boundingBox) object.geometry.computeBoundingBox(); local = object.geometry.boundingBox; }
    if (local) bounds.union(world.copy(local).applyMatrix4(object.matrixWorld));
  }
  return bounds.isEmpty() ? null : bounds;
}

export function authoredShadowCaster(node: Object3D): boolean {
  if (!semanticZone(node)) return false;
  for (let current: Object3D | null = node; current; current = current.parent) {
    if (typeof current.userData.foundryCastShadow === "boolean") return current.userData.foundryCastShadow;
  }
  return true;
}

/**
 * The intentional cutaway opens only buildings whose interior is illustrated: the expansion
 * hall, and the legacy USAC process building while its single vessel stands for the
 * pre-expansion process. Every other legacy roof stays on in every historical state.
 * (V12 hid all 56 roofs, stripping the whole legacy plant for one illustrative vessel.)
 */
export function cutawayScopes(cutaway: boolean, legacyInterior: boolean): CutawayScopes {
  if (!cutaway) return NO_CUTAWAY;
  return new Set<RoofScope>(legacyInterior ? ["expansion", "legacy-process"] : ["expansion"]);
}
/** Reveal whole authored pieces; never move, rescale or swap the corrected pad.
 * Progress is reconstructed from the date, including backwards seeks. */
export function phaseVisible(meta: BlenderMetadata, state: ConstructionState, cutaway: CutawayScopes): boolean {
  if (meta.foundryIllustrativeReplacement || meta.foundrySiteHidden) return false;
  // An untagged roof is treated as a closed legacy roof: never stripped by the cutaway.
  if (meta.foundryRoof && cutaway.has(meta.foundryRoofScope ?? "legacy") && meta.foundryRoofScope !== "legacy") return false;
  const phase = meta.foundryPhase ?? "static";
  if (phase === "static") return true;
  if (phase === "temporary") return state.phase !== "preconstruction" && state.phase !== "commissioning";
  if (phase === "reinforcement") return state.phase === "foundation" && state.slab < 1;
  const amount = { foundation: state.slab, steel: state.frames, enclosure: state.walls, roof: state.roof, equipment: state.equipment }[phase];
  const count = Math.max(1, meta.foundryRevealCount ?? 1);
  const threshold = Math.min(1, ((meta.foundryRevealIndex ?? 0) + 1) / count);
  return amount > 0 && amount + 1e-8 >= threshold;
}
export function applyConstruction(index: Pick<BlenderSceneIndex, "objects">, state: ConstructionState, cutaway: CutawayScopes) {
  for (const object of index.objects) object.visible = phaseVisible(object.userData as BlenderMetadata, state, cutaway);
}

/** r186 compiles hidden meshes too, but making the intention explicit also
 * protects this contract across renderer revisions. Restoration is synchronous:
 * no future building can leak into a draw while shader compilation is pending. */
export function withAllConstructionVisible<T>(objects: readonly Object3D[], compile: () => T): T {
  const visibility = objects.map(object => object.visible);
  objects.forEach(object => { object.visible = true; });
  try { return compile(); } finally { objects.forEach((object, index) => { object.visible = visibility[index]; }); }
}

export function validateExpansionRoot(scene: Group) {
  scene.updateMatrixWorld(true);
  let root: Object3D | undefined;
  scene.traverse(object => { if (canonicalNodeName(object) === "EXPANSION_51x36_5m_APPROX") root = object; });
  if (!root) throw new Error("V11 expansion root missing");
  const position = root.getWorldPosition(new Vector3());
  if (position.distanceTo(new Vector3(...EXPANSION_V11.position)) > 0.02) throw new Error("V11 expansion origin is invalid");
  const axis = new Vector3(1, 0, 0).transformDirection(root.matrixWorld);
  const yaw = Math.atan2(-axis.z, axis.x);
  if (Math.abs(yaw - EXPANSION_V11.yaw) > 0.002) throw new Error("V11 expansion yaw is invalid");
  const scale = root.getWorldScale(new Vector3());
  if (scale.distanceTo(new Vector3(1, 1, 1)) > 0.002) throw new Error("V11 expansion must remain in metres");
}

/** Called cooperatively by the loader in small batches, never per frame. */
export function indexBlenderObject(index: BlenderSceneIndex, object: Object3D) {
  if (object.userData.foundryPhase || object.userData.foundryRoof) index.objects.push(object);
  if (object.userData.foundryRoof) index.roofs.push(object);
  const zone = semanticZone(object);
  if (zone) { const nodes = index.zones.get(zone) ?? []; nodes.push(object); index.zones.set(zone, nodes); }
  if (object instanceof Mesh) {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => index.materials.add(material));
    // Distant forest remains instanced and frustum-culled in exported spatial
    // cells. Restrict live shadow casting to the facility's authored surfaces.
    object.castShadow = authoredShadowCaster(object);
    object.receiveShadow = !object.name.toLowerCase().includes("water");
    object.frustumCulled = true;
    object.matrixAutoUpdate = false;
    // Ground is tested only on clicks for occlusion. Hover never scans terrain
    // triangles or forest instances; visible empty ground still clears selection.
    if (!zone) {
      if (!(object instanceof InstancedMesh)) index.pickBlockers.push(object);
      object.raycast = () => undefined;
    }
  }
}

/** One scene owns shared resources. Dispose each once, including image bitmaps;
 * primitive mounts opt out of R3F automatic disposal to avoid double cleanup. */
export function disposeBlenderScene(scene: Object3D) {
  const geometries = new Set<Mesh["geometry"]>(), materials = new Set<Material>(), textures = new Set<Texture>();
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    // InstancedMesh owns instanceMatrix/instanceColor GPU buffers separately
    // from its shared geometry. Their renderer disposal event is required too.
    if (object instanceof InstancedMesh) object.dispose();
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  for (const material of materials) for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
  const images = new Set<{ close?: () => void }>();
  textures.forEach(texture => { texture.dispose(); const bitmap = texture.source.data as { close?: () => void } | undefined; if (bitmap) images.add(bitmap); });
  images.forEach(bitmap => bitmap.close?.());
}

/** A round-trip drag still counts as a drag even if pointer-up is near down. */
export class SelectionGesture {
  private start: [number, number] | null = null;
  dragged = false;
  begin(x: number, y: number) { this.start = [x, y]; this.dragged = false; }
  move(x: number, y: number) { if (this.start && Math.hypot(x - this.start[0], y - this.start[1]) > 4) this.dragged = true; }
  accepts(delta = 0) { return !this.dragged && delta <= 4; }
}

/** Compile completion is insufficient: the first complete draw must have had a
 * presentation opportunity before the existing black loading veil is removed. */
export class CompleteFrameGate {
  private compiled = false;
  private draws = 0;
  compilationFinished() { this.compiled = true; }
  beforeFrame() {
    if (!this.compiled) return { draw: false, requestFrame: false, reveal: false };
    const frame = ++this.draws;
    return { draw: true, requestFrame: frame === 1, reveal: frame === 2 };
  }
}
