import { BufferAttribute, BufferGeometry } from "three";
import { buildCanopyMap, buildTerrainGeometry, placeBoulders, plantShrubs, plantTrees } from "../landscape";
import { buildSiteMap, prepareTerrainCache, terrainCacheData } from "../../terrain/terrain";
import { inMineWorks } from "../../../operations/construction/earthworks";
import { plantFootprints } from "../../plant/plant";

/** Transfer plain arrays, never Three objects or a renderer. The procedural
 * generators and their ordering/inputs are the same as the original Landscape.
 */
export interface PreparedGeometry {
  attributes: Record<string, { array: Float32Array; itemSize: number }>;
  index: Uint16Array | Uint32Array | null;
}
export function packGeometry(geometry: BufferGeometry): PreparedGeometry {
  const attributes = Object.fromEntries(Object.entries(geometry.attributes).map(([name, attribute]) =>
    [name, { array: attribute.array as Float32Array, itemSize: attribute.itemSize }]));
  const index = geometry.index?.array as Uint16Array | Uint32Array | undefined;
  geometry.dispose();
  return { attributes, index: index ?? null };
}
export function unpackGeometry(data: PreparedGeometry) {
  const geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(data.attributes)) geometry.setAttribute(name, new BufferAttribute(attribute.array, attribute.itemSize));
  if (data.index) geometry.setIndex(new BufferAttribute(data.index, 1));
  return geometry;
}

/** Yielding fallback for environments that disable workers. The normal path
 * runs all of these stages in a worker, so even long individual stages cannot
 * starve the loading orb's main-thread canvas loop.
 */
export async function buildLandscapeData(yieldStage: () => Promise<void> = async () => {},
  run: <T>(stage: string, build: () => T) => T = (_stage, build) => build(), cooperative = false) {
  const ground = cooperative ? await prepareTerrainCache(yieldStage) : run("heightfield", terrainCacheData);
  await yieldStage();
  const trees = run("trees", plantTrees);
  await yieldStage();
  const shrubs = run("shrubs", () => plantShrubs(trees));
  await yieldStage();
  const boulders = run("boulders", () => placeBoulders(trees));
  await yieldStage();
  const canopy = run("canopy map", () => buildCanopyMap(trees.filter(p => !inMineWorks(p.x, p.z, 3)), shrubs.filter(p => !inMineWorks(p.x, p.z, 2)),
    plantFootprints().filter(p => !(p.x > -34 && p.x < 7 && p.z > -23 && p.z < 3))));
  await yieldStage();
  const site = run("site map", buildSiteMap);
  await yieldStage();
  const terrain = run("terrain mesh", () => packGeometry(buildTerrainGeometry()));
  return { ground, trees, shrubs, boulders, canopy, site, terrain };
}
export type LandscapeData = Awaited<ReturnType<typeof buildLandscapeData>>;
export function landscapeTransfers(data: LandscapeData): ArrayBuffer[] {
  return [...new Set([data.ground.field.buffer, ...data.ground.roads.flatMap(road => [road.heights.buffer, road.lengths.buffer]),
    data.canopy.data.buffer, data.site.data.buffer, ...Object.values(data.terrain.attributes).map(a => a.array.buffer),
    ...(data.terrain.index ? [data.terrain.index.buffer] : [])])] as ArrayBuffer[];
}
