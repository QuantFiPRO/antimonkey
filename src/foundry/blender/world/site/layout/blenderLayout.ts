import { Box3,BufferGeometry,CatmullRomCurve3,Group,Matrix4,Mesh,Object3D,TubeGeometry,Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SITE_LAYOUT,siteEditMatrix,type SiteLayout } from "./site/blenderSiteData";
import { siteGroundHeight } from "../roads/blenderRoadSurface";
import { findNamed,gradeSiteGround } from "./blenderLayoutGround";
import {
_box,
type InstanceSelection,
selectEditNodes,
selectEditInstances,
cloneInstances,
materialNamed,
type Vec3,
catenaryPoints,
transformInstances,
transformWorld,
laneGeometry,
equipmentGeometry,
} from "./blenderLayoutGeometry";

export { SITE_LAYOUT, exportedGroundHeight, siteEditMatrix } from "./site/blenderSiteData";
export type { SiteLayout } from "./site/blenderSiteData";
export { siteGroundHeight } from "../roads/blenderRoadSurface";

export interface GroundGradeReport {
  /** 2 m terrain cells split for the earthworks, and terrain vertices the grading moved. */
  refinedCells: number; gradedVertices: number;
  /** Rock and yard overlay vertices carried with the ground. */
  overlayVertices: number;
  /** Trees and shrubs re-seated on graded ground, and those cleared from a road or its toe. */
  vegetationMoved: number; vegetationRemoved: number;
}
export interface SiteLayoutReport { edited: number; hidden: number; cloned: number; lanes: number; poles: number; spans: number; equipment: number; missing: string[]; ground?: GroundGradeReport }
export interface SiteFootprints {
  /** Ground areas whose baked occlusion belongs to something moved or hidden (glTF XZ polygons). */
  vacated: number[][][];
  /** Ground areas newly covered by moved, cloned or added objects. */
  occupied: number[][][];
}

/** XZ outline of an object's world bounds as a rectangle polygon. */
function outline(object: Object3D): number[][] {
  _box.setFromObject(object);
  return [[_box.min.x, _box.min.z], [_box.max.x, _box.min.z], [_box.max.x, _box.max.z], [_box.min.x, _box.max.z]];
}
/** XZ footprint of an object's local bounds under its world matrix (keeps rotation). */
function footprint(object: Object3D): number[][] {
  object.updateWorldMatrix(true, true);
  const inverse = object.matrixWorld.clone().invert(), local = new Box3();
  object.traverse(child => {
    if (!(child instanceof Mesh) || !child.geometry) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    local.union(child.geometry.boundingBox!.clone().applyMatrix4(inverse.clone().multiply(child.matrixWorld)));
  });
  if (local.isEmpty()) return outline(object);
  const corners = [[local.min.x, local.min.z], [local.max.x, local.min.z], [local.max.x, local.max.z], [local.min.x, local.max.z]];
  return corners.map(([x, z]) => { const p = new Vector3(x, local.min.y, z).applyMatrix4(object.matrixWorld); return [p.x, p.z]; });
}

/**
 * Applies the layout in place: clones first (they copy the authored node), then the service-line
 * poles (copied from a pole that is hidden afterwards), node edits, the new lanes and the yard
 * equipment. Returns what changed and the ground footprints for the occlusion repair.
 */
export function applySiteLayout(scene: Object3D, site: SiteLayout = SITE_LAYOUT): { report: SiteLayoutReport; footprints: SiteFootprints; casters: Mesh[] } {
  scene.updateMatrixWorld(true);
  const report: SiteLayoutReport = { edited: 0, hidden: 0, cloned: 0, lanes: 0, poles: 0, spans: 0, equipment: 0, missing: [] };
  const footprints: SiteFootprints = { vacated: [], occupied: [] };
  const casters: Mesh[] = [];
  const selections = new Map<string, Object3D[]>(), instanceSelections = new Map<string, InstanceSelection[]>();
  for (const edit of site.edits) {
    const nodes = selectEditNodes(scene, edit), instances = selectEditInstances(scene, edit);
    if (!nodes.length && !instances.length) report.missing.push(edit.id);
    instanceSelections.set(edit.id, edit.clone ? instances.map(selection => { report.cloned += selection.indices.length; return cloneInstances(selection, edit.id); }) : instances);
    if (edit.clone) {
      selections.set(edit.id, nodes.map(node => {
        const copy = node.clone(true);
        copy.userData = { ...node.userData, foundrySiteClone: edit.id };
        node.parent?.add(copy);
        copy.updateMatrixWorld(true);
        report.cloned++;
        return copy;
      }));
    } else selections.set(edit.id, nodes);
  }
  // Service line: pole copies stand on the terrain grid; conductors sag between crossarm tops.
  const added = new Group(); added.name = "V15_SiteAdditions"; added.userData = { foundryPhase: "static" };
  const source = findNamed(scene, site.power.poleSource);
  const tops = new Map<string, Vector3>();
  if (source) {
    source.updateWorldMatrix(true, true);
    const bounds = new Box3().setFromObject(source), base = new Vector3((bounds.min.x + bounds.max.x) / 2, bounds.min.y, (bounds.min.z + bounds.max.z) / 2), height = bounds.max.y - bounds.min.y;
    for (const pole of site.power.poles) {
      const [x, z] = pole.at, ground = siteGroundHeight(x, z);
      // A copy of the pole node (one mesh or a multi-material group) re-based onto the terrain.
      const copy = source.clone(true);
      copy.name = `V15_Pole_${pole.id}`;
      copy.matrix.makeTranslation(x, ground, z).multiply(new Matrix4().makeRotationY((pole.yaw ?? 0) * Math.PI / 180))
        .multiply(new Matrix4().makeTranslation(-base.x, -base.y, -base.z)).multiply(source.matrixWorld);
      copy.matrix.decompose(copy.position, copy.quaternion, copy.scale);
      copy.matrixAutoUpdate = false;
      copy.traverse(child => { child.userData = { foundrySiteCaster: true }; if (child instanceof Mesh) casters.push(child); });
      added.add(copy); report.poles++;
      tops.set(pole.id, new Vector3(x, ground + height - .4, z));
    }
  } else report.missing.push(site.power.poleSource);
  const cable = materialNamed(scene, "V7_UtilityCable");
  const wires: BufferGeometry[] = [];
  for (const span of site.power.spans) {
    const a = tops.get(span.from), b = span.to ? tops.get(span.to) : span.toPoint ? new Vector3(...(span.toPoint as Vec3)) : undefined;
    if (!a || !b) continue;
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / length, nz = (b.x - a.x) / length;
    for (const offset of span.service ? [0] : [-.9, 0, .9]) {
      const points = catenaryPoints(a.clone().add(new Vector3(nx * offset, 0, nz * offset)), b.clone().add(new Vector3(nx * offset, 0, nz * offset)), span.service);
      wires.push(new TubeGeometry(new CatmullRomCurve3(points), 24, .05, 4, false));
    }
    report.spans++;
  }
  if (cable && wires.length) {
    const mesh = new Mesh(mergeGeometries(wires.map(wire => wire.toNonIndexed())), cable);
    mesh.name = "V15_ServiceLine_Conductors"; mesh.userData = { foundrySiteCaster: true };
    added.add(mesh); casters.push(mesh);
  }
  wires.forEach(wire => wire.dispose());
  // Node edits.
  for (const edit of site.edits) {
    const nodes = selections.get(edit.id) ?? [];
    if (edit.hide) {
      for (const node of nodes) {
        if (edit.occlusion !== false) footprints.vacated.push(outline(node));
        node.visible = false;
        node.traverse(child => { child.userData.foundrySiteHidden = true; });
        report.hidden++;
      }
      continue;
    }
    const world = siteEditMatrix(edit);
    for (const selection of instanceSelections.get(edit.id) ?? []) { transformInstances(selection, world); report.edited += selection.indices.length; }
    for (const node of nodes) {
      const occlusion = edit.occlusion !== false;
      if (occlusion && !edit.clone) footprints.vacated.push(footprint(node));
      transformWorld(node, world);
      if (occlusion) footprints.occupied.push(footprint(node));
      report.edited++;
    }
  }
  // Lanes. A replacing lane hides the exported road it supersedes.
  const road = materialNamed(scene, "V10_PBR_WornGravelRoad");
  for (const lane of site.lanes) {
    if (!road) { report.missing.push("V10_PBR_WornGravelRoad"); break; }
    if (lane.replaces) {
      const old = findNamed(scene, lane.replaces);
      if (old) { old.visible = false; old.traverse(child => { child.userData.foundrySiteHidden = true; }); }
    }
    const mesh = new Mesh(laneGeometry(lane), road);
    mesh.name = `Road_V15_${lane.name}`; mesh.receiveShadow = true;
    added.add(mesh); report.lanes++;
  }
  // V15.1: the ground under and beside the lanes is graded to their surfaces.
  if (site === SITE_LAYOUT) report.ground = gradeSiteGround(scene);
  for (const item of site.equipment) {
    const material = materialNamed(scene, item.material), geometry = equipmentGeometry(item);
    if (!material || !geometry) { report.missing.push(item.id); continue; }
    const mesh = new Mesh(geometry, material);
    mesh.name = `V15_Equipment_${item.id}`; mesh.userData = { foundrySiteCaster: true };
    added.add(mesh); casters.push(mesh); report.equipment++;
    if (item.at) {
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      footprints.occupied.push([[box.min.x, box.min.z], [box.max.x, box.min.z], [box.max.x, box.max.z], [box.min.x, box.max.z]]);
    }
  }
  scene.add(added);
  added.updateMatrixWorld(true);
  return { report, footprints, casters };
}

export {
  GRADED_GROUND, signedDistance, OCCLUSION_REPAIR, repairOcclusion,
} from "./blenderLayoutGround";
export { repairOcclusionTexture } from "./blenderOcclusionTexture";

export { resampleLane, siteRoads, selectEditInstances, laneGeometry, catenaryPoints } from "./blenderLayoutGeometry";
