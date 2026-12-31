import { describe, expect, it } from "vitest";
import { PageTextureResidency, pageTextureResolution, resolutionChanged, restingLodBias } from "./textureResidency";

describe("bounded financial page texture residency", () => {
  it("retains at most four live maps through an arbitrarily long publication", async () => {
    let live = 0, peak = 0;
    const residency = new PageTextureResidency(async (id: number) => { live++; peak = Math.max(peak, live); return { id }; }, () => { live--; });
    for (let spread = 0; spread < 200; spread++) {
      await residency.ensure([spread * 2, spread * 2 + 1]);
      await residency.ensure([spread * 2, spread * 2 + 1, spread * 2 + 2, spread * 2 + 3]);
      expect(residency.resources.size).toBe(4);
    }
    expect(peak).toBe(4);
    residency.dispose(); expect(live).toBe(0);
  });

  it("disposes superseded asynchronous raster results before starting a new working set", async () => {
    let resolveFirst!: (value: string) => void;
    const released: string[] = [], created: string[] = [];
    const residency = new PageTextureResidency((key: string) => {
      created.push(key);
      return key === "old" ? new Promise<string>(resolve => { resolveFirst = resolve; }) : Promise.resolve(key);
    }, resource => released.push(resource));
    const first = residency.ensure(["old"]);
    await Promise.resolve();
    const last = residency.ensure(["new-a", "new-b"]);
    resolveFirst("old");
    expect(await first).toBe(false); expect(await last).toBe(true);
    expect(released).toEqual(["old"]);
    expect(created).toEqual(["old", "new-a", "new-b"]);
    expect([...residency.resources.keys()]).toEqual(["new-a", "new-b"]);
    residency.dispose();
  });

  it("reuses active maps on reversal, recovers from a failed raster and enforces capacity", async () => {
    const created: string[] = [];
    const residency = new PageTextureResidency(async (key: string) => { created.push(key); if (key === "bad") throw new Error("Raster failed"); return key; }, () => undefined);
    await residency.ensure(["a", "b", "c", "d"]);
    await residency.ensure(["a", "b", "c", "d"]);
    expect(created).toHaveLength(4);
    await expect(residency.ensure(["bad"])).rejects.toThrow("Raster failed");
    await expect(residency.ensure(["ok"])).resolves.toBe(true);
    await expect(residency.ensure(["1", "2", "3", "4", "5"])).rejects.toThrow("working set");
    residency.dispose();
  });

  it("releases a late result exactly once after unmount", async () => {
    let finish!: (value: number) => void;
    const released: number[] = [];
    const residency = new PageTextureResidency(() => new Promise<number>(resolve => { finish = resolve; }), value => released.push(value));
    const task = residency.ensure([1]); await Promise.resolve(); residency.dispose(); residency.dispose();
    finish(1); expect(await task).toBe(false); expect(released).toEqual([1]);
    expect(await residency.ensure([2])).toBe(false);
  });

  it("matches the raster to the on-screen page, keeps a mip chain and respects tiers and device limits", () => {
    const ceiling = pageTextureResolution();
    expect(ceiling).toEqual({ width: 2048, height: 2867, rgba8Bytes: 2048 * 2867 * 4, mipmappedBytes: Math.ceil(2048 * 2867 * 4 * 4 / 3) });
    // About 434 / 504 CSS px pages on 1280 x 800 and 1440 x 900 windows.
    expect(pageTextureResolution("desktop", 16384, 434)).toMatchObject({ width: 576, height: 806 });
    expect(pageTextureResolution("desktop", 16384, 504 * 1.5)).toMatchObject({ width: 960, height: 1344 });
    expect(pageTextureResolution("desktop", 16384, 2400).width).toBe(2048);
    expect(pageTextureResolution("print", 16384, 2400).width).toBe(2560);
    expect(pageTextureResolution("compact", 16384, 2400).width).toBe(1024);
    expect(pageTextureResolution("desktop", 16384, 100).width).toBe(512);
    expect(pageTextureResolution("desktop", 2048).height).toBe(2048);
    for (const pixels of [434, 504, 756, 1100]) {
      const resolution = pageTextureResolution("desktop", 16384, pixels);
      expect(resolution.width / pixels).toBeGreaterThanOrEqual(1.25);
      // Resting pages sample mip level 0: the bias cancels the oversampling.
      expect(Math.log2(resolution.width / pixels) + restingLodBias(resolution, pixels)).toBeCloseTo(0, 6);
    }
    // Four mipmapped display-matched maps at 1440 x 900, DPR 1.5 stay far below V4's 89.6 MiB.
    expect(pageTextureResolution("desktop", 16384, 756).mipmappedBytes * 4 / 2 ** 20).toBeLessThan(27);
    expect(resolutionChanged(pageTextureResolution("desktop", 16384, 434), pageTextureResolution("desktop", 16384, 450))).toBe(false);
    expect(resolutionChanged(pageTextureResolution("desktop", 16384, 434), pageTextureResolution("desktop", 16384, 600))).toBe(true);
    expect(() => pageTextureResolution("desktop", 0)).toThrow();
  });

  it("re-rasterises resident pages in place one at a time after a resize", async () => {
    let generation = 0, live = 0, peak = 0;
    const released: string[] = [];
    const residency = new PageTextureResidency(async (key: string) => { live++; peak = Math.max(peak, live); return `${key}@${generation}`; }, resource => { live--; released.push(resource); });
    await residency.ensure(["a", "b", "c", "d"]);
    generation = 1;
    expect(await residency.refreshAll()).toBe(true);
    expect([...residency.resources.values()]).toEqual(["a@1", "b@1", "c@1", "d@1"]);
    expect(released).toEqual(["a@0", "b@0", "c@0", "d@0"]);
    expect(peak).toBe(5);
    // Navigation supersedes an in-flight refresh without losing pages.
    generation = 2;
    const refresh = residency.refreshAll();
    const navigation = residency.ensure(["c", "d"]);
    expect(await refresh).toBe(false); expect(await navigation).toBe(true);
    expect([...residency.resources.keys()]).toEqual(["c", "d"]);
    residency.dispose(); expect(live).toBe(0);
  });
});
