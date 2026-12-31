/**
 * The land around the plant, as pure data: the terrain mesh, where every tree
 * and shrub stands, the crown meshes they are drawn with, and a canopy map the
 * ground shader reads for the shade under and beside them. No React and no GL
 * here, so the same numbers drive the scene and any offline check of it.
 *
 * Western Montana, seen straight down in late summer: Douglas-fir and larch
 * with ragged, star-shaped whorls; open ponderosa pine with clumped tufts;
 * cottonwood and willow along the creek; sagebrush and bitterbrush in the dry
 * grass. Stands are clumped by age, the ground under them is darker litter,
 * drier south-facing ground favours pine, the draws favour fir, and a scatter
 * of beetle-killed crowns breaks the green as it does there.
 */

export {
  type CrownKind, crownGeometries,
} from "./surface/landscapeCrowns";

export { KEY_LIGHT, LIVE_SHADOW, liveShadowCoverage, buildTerrainGeometry } from "./surface/landscapeTerrain";

export { type Tree, type Shrub, CROWN_VARIANTS, plantTrees, plantShrubs, type Boulder, placeBoulders } from "./surface/landscapeVegetation";

export { CANOPY_TEXELS_PER_UNIT, buildCanopyMap, GROUND_GLSL } from "./surface/landscapeGround";
