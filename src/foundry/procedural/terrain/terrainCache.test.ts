import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROADS } from "../../operations/site";
import type { TerrainCacheData } from "./terrain";

// Captured from HEAD's original synchronous terrain generator, including every
// Float32 field sample and road profile. Operation ordering/values must not drift.
const BASELINE_SHA256 = "f314b6d3bd5e6f29a84f42bb83a2acc8d85cade332c9bbf5bc2e8fa66542f242";
function digest(cache: TerrainCacheData) {
  const hash = createHash("sha256"), bytes = (array: Float32Array) => new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  hash.update(bytes(cache.field));
  for (const road of cache.roads) { hash.update(road.id); hash.update(bytes(road.heights)); hash.update(bytes(road.lengths)); }
  return hash.digest("hex");
}
beforeEach(() => vi.resetModules());

describe("worker-prepared terrain sampler", () => {
  it("preserves the original heightfield and every road profile byte for byte", async () => {
    const terrain = await import("./terrain");
    expect(digest(terrain.terrainCacheData())).toBe(BASELINE_SHA256);
  });

  it("installs transferred buffers before first sampling without rebuilding or copying them", async () => {
    const workerTerrain = await import("./terrain"), cache = structuredClone(workerTerrain.terrainCacheData());
    const samples = [[0, 0], [-179, -139], [50.25, -45.75], [179, 139]];
    const heights = samples.map(([x, z]) => workerTerrain.groundHeight(x, z));
    const roadHeights = Object.entries(ROADS).map(([id, road]) => workerTerrain.roadLevel(id, ...road.points[0]));
    const buffers = [cache.field.buffer, ...cache.roads.flatMap(road => [road.heights.buffer, road.lengths.buffer])];
    const received = structuredClone(cache, { transfer: buffers });
    expect(cache.field.byteLength).toBe(0);
    vi.resetModules();
    const mainTerrain = await import("./terrain"), start = performance.now();
    mainTerrain.installTerrainCache(received);
    const restored = mainTerrain.terrainCacheData();
    console.info("FOUNDRY_TERRAIN_CACHE_INSTALL_MS", +(performance.now() - start).toFixed(3));
    expect(restored.field).toBe(received.field);
    expect(restored.roads.every((road, i) => road.heights === received.roads[i].heights && road.lengths === received.roads[i].lengths)).toBe(true);
    expect(digest(restored)).toBe(BASELINE_SHA256);
    expect(samples.map(([x, z]) => mainTerrain.groundHeight(x, z))).toEqual(heights);
    expect(Object.entries(ROADS).map(([id, road]) => mainTerrain.roadLevel(id, ...road.points[0]))).toEqual(roadHeights);
  });

  it("rejects incompatible or incomplete worker data without replacing a valid cache", async () => {
    const terrain = await import("./terrain"), original = terrain.terrainCacheData();
    for (const invalid of [
      { ...original, columns: original.columns + 1 },
      { ...original, field: new Float32Array(1) },
      { ...original, roads: original.roads.slice(1) },
      { ...original, roads: original.roads.map((road, i) => i === 1 ? original.roads[0] : road) },
      { ...original, roads: original.roads.map((road, i) => i === 0 ? { ...road, heights: new Float32Array(1) } : road) },
    ]) expect(() => terrain.installTerrainCache(invalid)).toThrow(/Invalid Foundry/);
    expect(terrain.terrainCacheData().field).toBe(original.field);
  });

  it("builds the same fallback field across bounded tasks rather than one cold synchronous task", async () => {
    const terrain = await import("./terrain");
    let yields = 0, last = performance.now(), longest = 0;
    const cache = await terrain.prepareTerrainCache(async () => {
      const now = performance.now(); longest = Math.max(longest, now - last); yields++; last = now;
    });
    console.info("FOUNDRY_FALLBACK_HEIGHTFIELD", JSON.stringify({ yields, longestBatchMs: +longest.toFixed(2) }));
    expect(yields).toBeGreaterThan(90);
    expect(digest(cache)).toBe(BASELINE_SHA256);
  });

  it("never exposes a partial field when fallback preparation is cancelled", async () => {
    const terrain = await import("./terrain"), cancelled = new DOMException("Cancelled", "AbortError");
    let yields = 0;
    await expect(terrain.prepareTerrainCache(async () => { if (++yields === 4) throw cancelled; })).rejects.toBe(cancelled);
    expect(digest(terrain.terrainCacheData())).toBe(BASELINE_SHA256);
  });
});
