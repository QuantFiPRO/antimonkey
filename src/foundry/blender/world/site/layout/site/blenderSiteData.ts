import { Matrix4 } from "three";
import layout from "../../../../../assets/site-layout-v15.json";
import manifest from "../../../../../assets/thompson-falls-v13.manifest.json";
import type { GroundPoint } from "../../../../../procedural/terrain/layout/layout";

/**
 * The V15 site layout as data, and the exported ground and obstacles it edits. A leaf module:
 * the layout (blenderLayout.ts), the graded road surface (blenderRoadSurface.ts) and the
 * activity (blenderActivity.ts) all read it, so none of them has to import another.
 */
type Vec3 = readonly [number, number, number];
export interface SiteEdit {
  id: string; nodes?: readonly string[]; within?: { root: string; min: readonly number[]; max: readonly number[]; prefix?: string };
  /** false: the edit does not change the baked ground occlusion (small props, vertical-only changes). */
  occlusion?: boolean;
  hide?: boolean; clone?: boolean; pivot?: readonly number[]; scale?: readonly number[]; rotate?: number; shearYZ?: number; translate?: readonly number[];
}
export interface SiteLane { name: string; width: number; points: readonly (readonly number[])[]; replaces?: string }
export interface SiteEquipment {
  id: string; shape: "cylinder" | "cone" | "box" | "duct"; material: string;
  at?: readonly number[]; radius?: number; height?: number; lift?: number; flip?: boolean; size?: readonly number[]; frame?: boolean;
  from?: readonly number[]; to?: readonly number[];
}
export interface SitePower {
  poleSource: string;
  poles: readonly { id: string; at: readonly number[]; yaw?: number }[];
  spans: readonly { from: string; to?: string; toPoint?: readonly number[]; service?: boolean }[];
}
export interface SiteLayout { edits: readonly SiteEdit[]; lanes: readonly SiteLane[]; power: SitePower; equipment: readonly SiteEquipment[] }
export const SITE_LAYOUT = layout as unknown as SiteLayout;

/**
 * The exported ground: bilinear lookup into the exporter-raycast terrain grid (2 m, glTF
 * metres). The near terrain mesh is a regular 2 m grid on the same lattice, so this is exact on
 * its vertices. Ground that V15.1 grades for the roads is `siteGroundHeight` (blenderRoadSurface.ts).
 */
export function exportedGroundHeight(x: number, z: number): number {
  const grid = manifest.groundGrid, gx = (x - grid.origin[0]) / grid.step, gz = (z - grid.origin[1]) / grid.step;
  const ix = Math.max(0, Math.min(grid.columns - 2, Math.floor(gx))), iz = Math.max(0, Math.min(grid.rows - 2, Math.floor(gz)));
  const tx = Math.max(0, Math.min(1, gx - ix)), tz = Math.max(0, Math.min(1, gz - iz));
  const h = grid.heights;
  return (h[iz][ix] * (1 - tx) + h[iz][ix + 1] * tx) * (1 - tz) + (h[iz + 1][ix] * (1 - tx) + h[iz + 1][ix + 1] * tx) * tz;
}

/** World-space edit in the glTF frame: translate · pivot · shear(Y += k·Z) · rotateY · scale · pivot⁻¹. */
export function siteEditMatrix(edit: SiteEdit): Matrix4 {
  const [px, py, pz] = (edit.pivot ?? [0, 0, 0]) as Vec3, [sx, sy, sz] = (edit.scale ?? [1, 1, 1]) as Vec3, [tx, ty, tz] = (edit.translate ?? [0, 0, 0]) as Vec3;
  const shear = new Matrix4().set(1, 0, 0, 0, 0, 1, edit.shearYZ ?? 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  return new Matrix4().makeTranslation(tx + px, ty + py, tz + pz)
    .multiply(shear)
    .multiply(new Matrix4().makeRotationY((edit.rotate ?? 0) * Math.PI / 180))
    .multiply(new Matrix4().makeScale(sx, sy, sz))
    .multiply(new Matrix4().makeTranslation(-px, -py, -pz));
}

export interface SiteObstacle { name: string; phase: string; bounds: { min: readonly number[]; max: readonly number[] }; footprint: readonly GroundPoint[] }
let siteObstacleCache: SiteObstacle[] | null = null;
/**
 * The exporter's obstacle footprints after the V15 site edits (hidden nodes dropped, moved and
 * cloned ones transformed by the same matrices the runtime applies). Used to plan and check paths
 * and to keep road grading off the yard; computed on first use only. The bag field's merged GLB
 * nodes are `Storage_Bag*` while the exporter names each bag `Storage_BulkBag_*`; both select the
 * same bags by centre.
 */
export function blenderSiteObstacles(): readonly SiteObstacle[] {
  if (siteObstacleCache) return siteObstacleCache;
  const source = manifest.obstacles as unknown as SiteObstacle[], out: SiteObstacle[] = [];
  const matches = (edit: SiteEdit, item: SiteObstacle) => {
    if (edit.nodes?.some(node => item.name === node || item.name.startsWith(`${node}_`))) return true;
    const within = edit.within;
    if (!within) return false;
    const prefix = within.prefix ?? "";
    if (prefix && !item.name.startsWith(prefix) && !(prefix === "Storage_Bag" && item.name.startsWith("Storage_BulkBag"))) return false;
    const xs = item.footprint.map(p => p[0]), zs = item.footprint.map(p => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    return cx >= within.min[0] && cx <= within.max[0] && cz >= within.min[1] && cz <= within.max[1];
  };
  const moved = (item: SiteObstacle, edit: SiteEdit, suffix = ""): SiteObstacle => {
    const m = siteEditMatrix(edit).elements;
    const footprint = item.footprint.map(([x, z]) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]] as GroundPoint);
    const y = (value: number) => m[5] * value + m[13];
    return { ...item, name: item.name + suffix, footprint, bounds: { min: [Math.min(...footprint.map(p => p[0])), y(item.bounds.min[1]), Math.min(...footprint.map(p => p[1]))], max: [Math.max(...footprint.map(p => p[0])), y(item.bounds.max[1]), Math.max(...footprint.map(p => p[1]))] } };
  };
  for (const item of source) {
    const edits = SITE_LAYOUT.edits.filter(edit => matches(edit, item));
    const primary = edits.find(edit => !edit.clone);
    if (primary?.hide) continue;
    out.push(primary ? moved(item, primary) : item);
    for (const edit of edits.filter(candidate => candidate.clone)) out.push(moved(item, edit, `_${edit.id}`));
  }
  return siteObstacleCache = out;
}
