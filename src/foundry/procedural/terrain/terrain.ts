import { installBuiltTerrain,initializeBuiltTerrain } from "./surface/terrainFields";
import { GRADED_ROADS,ROADS,segmentDistance,terraceAt } from "../../operations/site";
import { type TerrainCacheData,ground,NX,NZ,RES,type Profiled,built,build,sampleField } from "./surface/terrainFields";

/** Capture the already-computed worker cache; no heightfield is recomputed. */
export function terrainCacheData(): TerrainCacheData {
  const data = ground();
  return { columns: NX, rows: NZ, resolution: RES, field: data.field,
    roads: [...data.roads].map(([id, road]) => ({ id, heights: road.heights, lengths: road.lengths })) };
}

/** Hydrate before mounting scene consumers. Validate without walking 404k cells
 * or copying buffers, so the transfer cannot become another main-thread stall. */
export function installTerrainCache(data: TerrainCacheData): void {
  const ids = ["highway", ...GRADED_ROADS];
  if (data.columns !== NX || data.rows !== NZ || data.resolution !== RES || !(data.field instanceof Float32Array) || data.field.length !== NX * NZ || data.roads.length !== ids.length)
    throw new Error("Invalid Foundry terrain cache");
  const roads = new Map<string, Profiled>();
  for (const { id, heights, lengths } of data.roads) {
    const road = ROADS[id];
    if (!ids.includes(id) || roads.has(id) || !road || !(heights instanceof Float32Array) || !(lengths instanceof Float32Array) || heights.length !== road.points.length || lengths.length !== road.points.length)
      throw new Error("Invalid Foundry road cache");
    roads.set(id, { road, heights, lengths });
  }
  installBuiltTerrain({ field: data.field, roads });
}

/** Only the worker-blocked path uses cooperative construction. Cancellation is
 * supplied by the caller's yield and never installs a partial cache. */
export async function prepareTerrainCache(yieldStage: () => Promise<void>): Promise<TerrainCacheData> {
  if (!built) {
    const steps = build();
    let next = steps.next();
    while (!next.done) { await yieldStage(); next = steps.next(); }
    initializeBuiltTerrain(next.value);
  }
  return terrainCacheData();
}

/** Graded ground height. Pads read exactly their level; roads their grade. */
export function terrainHeight(x: number, z: number): number {
  const pad = terraceAt(x, z);
  return pad ? pad.y : sampleField(ground().field, x, z);
}
/** The heightfield alone, without the exact pad test: for slopes and shading, where a pad edge's half-sample blend does not matter. */
export function groundHeight(x: number, z: number): number {
  return sampleField(ground().field, x, z);
}
/** The level of a named road at a point on it (or the nearest point of it). */
export function roadLevel(id: string, x: number, z: number): number {
  const graded = ground().roads.get(id);
  if (!graded) return terrainHeight(x, z);
  const { points, } = graded.road;
  let best = Infinity, at = 0;
  for (let s = 1; s < points.length; s++) {
    const d = segmentDistance(x, z, points[s - 1], points[s]);
    if (d < best) { best = d; at = s; }
  }
  return (graded.heights[at - 1] + graded.heights[at]) / 2;
}

export { SHOULDER, type TerrainCacheData } from "./surface/terrainFields";

export { roadClearance, siteDistance, SITE_MAP, buildSiteMap } from "./surface/terrainSiteMap";
