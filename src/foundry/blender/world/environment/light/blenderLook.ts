import { Color,LinearSRGBColorSpace,Material,Mesh,MeshStandardMaterial,type Object3D,type Texture } from "three";
import { SNOW_SURFACES,withSnow } from "../weather/blenderSeason";
import { GROUND_MATERIAL,PLANAR_GROUND_MATERIALS,GROUND_OVERLAYS,ROAD_MATERIALS,WATER_MATERIAL,WATER_REFLECTION } from "./blenderLighting";
import { repairPlanarGroundUv,roadMaterial,biasOverlay } from "./blenderLookMaterials";

export interface LookReport { foliageMaterials: number; roadMaterials: number; groundOcclusion: boolean;
  /** The shared near-ground occlusion map (V15 repairs it for moved buildings). */
  groundTexture?: Texture; planarUvRepairs: number; overlays: number; snowMaterials: number; shadowTexelMetres?: number;
  /** V17: authored materials given the afternoon albedo balance, and per-building cladding copies. */
  balancedMaterials?: number; claddingVariants?: number }
const meshName = (object: Object3D) => (typeof object.userData.name === "string" ? object.userData.name : object.name);
/**
 * V17 albedo balance (linear multipliers on the authored maps), matched to the aerial under the
 * afternoon light above: tan dirt and gravel (not grey-lavender), a golden-tan field, teal-sage
 * cladding with lighter grey-green roofs instead of uniform mint.
 */
export const ALBEDO_BALANCE: Readonly<Record<string, readonly [number, number, number]>> = {
  Terrain_VertexColor_PBR: [1.12, 1.03, .82],
  CutBank_Rock: [1.05, .98, .87],
  V10_PBR_WornGravelRoad: [1.07, .98, .85],
  V7_PBR_Weathered_Mint_Cladding: [.8, .95, 1.06],
  PBR_Sage_CorrugatedSteel: [.88, .97, 1.02],
  PBR_Weathered_GalvanizedRoof: [.95, 1, .95],
  V7_Baked_DistantForestGround: [1.06, 1.02, .9],
};
/** Cladding painted building by building: each building's panels vary a little in value and hue. */
export const CLADDING_VARIATION = { materials: new Set(["V7_PBR_Weathered_Mint_Cladding", "PBR_Sage_CorrugatedSteel"]), value: .06, hue: .05 } as const;
/** The building a mesh belongs to: its ancestor just below the site frame or a "..._ROOT" group, or a
 * whole "..._PHASE" group (the expansion hall's walls are one building). */
export function buildingOf(object: Object3D): string {
  let node = object;
  for (;;) {
    const parent = node.parent;
    if (!parent || !parent.parent) return meshName(node);
    const name = meshName(parent);
    if (/_PHASE$/.test(name)) return name;
    if (/^TF_SITE_LOCAL_METERS$|_ROOT(\.\d+)?$/.test(name)) return meshName(node);
    node = parent;
  }
}
const nameHash = (name: string, salt: number) => { let h = 2166136261 ^ salt; for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619); return ((h >>> 0) / 4294967296) * 2 - 1; };
/** Per-building cladding multiplier (deterministic in the building's name): value and a teal/sage lean. */
export function claddingVariation(building: string): [number, number, number] {
  const value = 1 + CLADDING_VARIATION.value * nameHash(building, 1), hue = CLADDING_VARIATION.hue * nameHash(building, 2);
  return [value * (1 + hue), value, value * (1 - hue)];
}
/** Applies non-foliage material policy in place (foliage is handled by the forest regrouping). */
export function applyLookMaterials(root: Object3D): LookReport {
  let groundAo: Texture | null = null;
  const geometryUsers = new Map<unknown, number>();
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    geometryUsers.set(object.geometry, (geometryUsers.get(object.geometry) ?? 0) + 1);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof MeshStandardMaterial && material.name === GROUND_MATERIAL && material.aoMap) groundAo = material.aoMap;
    }
  });
  const replacements = new Map<Material, Material>(), overlays = new Map<Material, Material>();
  let roads = 0, repairs = 0, biased = 0;
  // V17 albedo balance, once per authored material (before road/overlay copies are made from it).
  const balanced = new Set<Material>();
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      const tint = material instanceof MeshStandardMaterial ? ALBEDO_BALANCE[material.name] : undefined;
      if (!tint || balanced.has(material)) continue;
      (material as MeshStandardMaterial).color.multiply(new Color().setRGB(tint[0], tint[1], tint[2], LinearSRGBColorSpace)); balanced.add(material);
    }
  });
  // Cladding varies building by building: one copy of the material per building.
  const painted = new Map<string, Material>();
  root.traverse(object => {
    if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
    const material = object.material;
    if (!(material instanceof MeshStandardMaterial) || !CLADDING_VARIATION.materials.has(material.name)) return;
    const building = buildingOf(object), key = `${material.uuid}|${building}`;
    let copy = painted.get(key);
    if (!copy) {
      const [r, g, b] = claddingVariation(building), own = material.clone();
      own.color.multiply(new Color().setRGB(r, g, b, LinearSRGBColorSpace)); painted.set(key, copy = own);
    }
    object.material = copy;
  });
  root.updateMatrixWorld(true);
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some(material => PLANAR_GROUND_MATERIALS.has(material.name)) && repairPlanarGroundUv(object, (geometryUsers.get(object.geometry) ?? 0) > 1)) repairs++;
    const overlay = GROUND_OVERLAYS[meshName(object)];
    const swap = (material: Material) => {
      if (!(material instanceof MeshStandardMaterial)) return material;
      if (PLANAR_GROUND_MATERIALS.has(material.name) && groundAo && !material.aoMap) { material.aoMap = groundAo; material.aoMapIntensity = 1; material.needsUpdate = true; }
      if (ROAD_MATERIALS.has(material.name) && groundAo) {
        let replacement = replacements.get(material);
        if (!replacement) { replacement = roadMaterial(material, groundAo); replacements.set(material, replacement); roads++; }
        return replacement;
      }
      // Environment lighting is the measured site probe at physical (unit) intensity. The pond is
      // the one exception: lying in the valley floor, its mirror direction meets the forested
      // slopes, not the open sky the probe (8 m above the yard) sees, so its sky reflection is damped.
      material.envMapIntensity = material.name === WATER_MATERIAL ? WATER_REFLECTION : 1;
      if (overlay) {
        // The yard shares the terrain's material: bias a private copy, never the terrain itself.
        let biasedCopy = overlays.get(material);
        if (!biasedCopy) { biasedCopy = material.clone(); biasOverlay(biasedCopy, overlay); overlays.set(material, biasedCopy); biased++; }
        return biasedCopy;
      }
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material);
  });
  // Seasonal snow on open ground (blenderSeason.ts): one program edit per ground material,
  // the yard's own copy by its mesh name so it holds less than the untrodden terrain.
  const snowy = new Set<Material>();
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(material instanceof MeshStandardMaterial) || snowy.has(material)) continue;
      const surface = SNOW_SURFACES[meshName(object)] ?? SNOW_SURFACES[material.name];
      if (!surface) continue;
      withSnow(material, surface.scale, surface.kind); snowy.add(material);
    }
  });
  return { foliageMaterials: 0, roadMaterials: roads, groundOcclusion: !!groundAo, groundTexture: groundAo ?? undefined, planarUvRepairs: repairs, overlays: biased, snowMaterials: snowy.size, balancedMaterials: balanced.size, claddingVariants: painted.size };
}

export { LOOK, type FoliageKind, FOLIAGE_MATERIALS, WATER_REFLECTION, GROUND_OVERLAYS, ROAD_OFFSET, sunDirection, LIGHT_BALANCE, SUN, afternoonSky, equirectTexture, bandRadiance, agxDisplay, horizonFogColor, installEnvironment, fitSunShadow } from "./blenderLighting";

export { FOLIAGE_ALBEDO, foliageMaterial, groundOcclusionUv, roadMaterial, planarUvError } from "./blenderLookMaterials";
