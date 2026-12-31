import { FURNACE_SLOTS, type GroundPoint } from "../../../procedural/terrain/layout/layout";
import { BATH_Y, buildIllustrativeInterior, type Part } from "../../../procedural/plant/plant";
import { ROUTES, type ProcessRoute, type RouteProgress } from "../../../operations/playback/routes/routes";
import type { ConstructionState } from "../../../operations/construction/construction";
import type { FoundryState, RouteId } from "../../../operations/types";

/** V11 already bakes this transform into its exported roots. Apply it ONLY to
 * the old engine's newly generated illustrative equipment, never to the GLB. */
export const BLENDER_EXPANSION_FRAME = {
  origin: [-100.9, 3.8, 5.8] as const,
  yaw: -52.3 * Math.PI / 180,
  width: 51,
  depth: 36.5,
};
export type BlenderPoint = readonly [number, number, number];
export function expansionLocalToWorld([x, y, z]: BlenderPoint): BlenderPoint {
  const { origin, yaw } = BLENDER_EXPANSION_FRAME, c = Math.cos(yaw), s = Math.sin(yaw);
  return [origin[0] + x * c + z * s, origin[1] + y, origin[2] - x * s + z * c];
}
export function expansionWorldToLocal([x, y, z]: BlenderPoint): BlenderPoint {
  const { origin, yaw } = BLENDER_EXPANSION_FRAME, c = Math.cos(yaw), s = Math.sin(yaw);
  const dx = x - origin[0], dz = z - origin[2];
  return [dx * c - dz * s, y - origin[1], dx * s + dz * c];
}
/** Preserve the old hall's 36 × 22 m equipment plan at metre scale, centered in
 * the 51 × 36.5 m Blender pad. This is an interior illustration, not a survey. */
export function blenderFurnacePosition(id: string): BlenderPoint | null {
  const slot = FURNACE_SLOTS.find(candidate => candidate.id === id);
  return slot ? expansionLocalToWorld([slot.x + 13, BATH_Y, slot.z + 10]) : null;
}
export const BLENDER_LEGACY_VESSEL = [22, 3.8 + BATH_Y, -57] as const;

/** Existing furnace, feed belt, launder, duct and crane geometry is preserved.
 * Buildings, roofs, roads and yards remain entirely the authored Blender scene. */
export function blenderInteriorParts(state: FoundryState, construction: ConstructionState): Part[] {
  const parts = buildIllustrativeInterior(state.facilities.expansion.installedFurnaces === null ? Math.floor(construction.equipment * 9) : 9);
  const installed = parts.filter(part => part.group === "install").map((part): Part => {
    const [x, y, z] = expansionLocalToWorld([part.x + 13, part.y, part.z + 10]);
    return { ...part, x, y, z, ry: part.ry + BLENDER_EXPANSION_FRAME.yaw };
  });
  // The original legacy vessel is centered at (-49.5,-4).
  const legacy = parts.filter(part => part.zone === "legacy")
    .map((part): Part => ({ ...part, x: part.x + 49.5 + BLENDER_LEGACY_VESSEL[0], y: part.y + 3.8, z: part.z + 4 + BLENDER_LEGACY_VESSEL[2] }));
  return [...installed, ...legacy];
}

const ground = ([x, , z]: BlenderPoint): GroundPoint => [x, z];
const e = (x: number, z: number) => ground(expansionLocalToWorld([x, 0, z]));
const f1 = ground(blenderFurnacePosition("F1")!), f4 = ground(blenderFurnacePosition("F4")!);
/** Above-roof conceptual routes. They explain process sequence, not surveyed
 * belts, actual shipment paths, rates, staffing or furnace utilization. */
export const BLENDER_PROCESS_ROUTES: Readonly<Record<RouteId, ProcessRoute>> = {
  purchased: { ...ROUTES.purchased, stages: ROUTES.purchased.stages.map((stage, i) => ({ ...stage,
    path: { points: [
      [[25, -84], [22, -75]],
      [[22, -75], [9, -73]],
      [[9, -73], [8, -52], [-14, -44]],
      [[-14, -44], [-50, -44], [-91, -38], e(-17, -16), f4],
      [f4, e(-11, 4), e(16, 4)],
      [e(16, 4), [-91, -38], [-50, -44], [8, -52], [8, -71]],
      [[8, -71], [22, -75], [25, -84]],
    ][i] as GroundPoint[], ...(stage.path.switchAt === undefined ? {} : { switchAt: 1 }) },
    ...(stage.legacyPath ? { legacyPath: { points: [
      [], [], [], [[-14, -44], [8, -44], [22, -57]],
      [[22, -57], [20, -58]], [[20, -58], [8, -60], [8, -71]],
    ][i] as unknown as GroundPoint[], ...(stage.legacyPath.switchAt === undefined ? {} : { switchAt: 1 }) } } : {}),
  })) },
  bolivia: { ...ROUTES.bolivia, stages: ROUTES.bolivia.stages.map((stage, i) => ({ ...stage,
    path: { points: [
      [[25, -84], [22, -75]],
      [[22, -75], [8, -75], [-39, -60]],
      [[-39, -60], [-91, -38], e(-17, -16), f1],
      [f1, e(-11, -4), e(16, -4)],
      [e(16, -4), [-91, -38], [-50, -44], [8, -52], [8, -71]],
    ][i] as GroundPoint[], ...(stage.path.switchAt === undefined ? {} : { switchAt: 1 }) },
  })) },
  stibnite: ROUTES.stibnite,
};

/** Same evidence gate as the original scene: exactly one illustrative vessel
 * may show heat, in cutaway, only after that route reaches the melt stage. */
export function blenderIllustratedHeat(route: RouteId, progress: RouteProgress, legacy: boolean, cutaway: boolean, forecast: boolean): BlenderPoint | null {
  if (!cutaway || forecast || route === "stibnite") return null;
  const source = BLENDER_PROCESS_ROUTES[route], melt = source.stages.findIndex(stage => stage.dwellForm === "molten");
  if (melt < 0 || progress.reachable <= melt) return null;
  if (route === "purchased" && legacy) return BLENDER_LEGACY_VESSEL;
  return blenderFurnacePosition(route === "purchased" ? "F4" : "F1");
}
