import { afterEach, describe, expect, it, vi } from "vitest";
import seed from "../../../shared/data/market/uamyChartSeed.json";
import { validateChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("offline desktop chart seed", () => {
  it("loads the unchanged seed once and validates it before first dashboard render", async () => {
    const fetcher = vi.fn(async () => Response.json(seed));
    vi.stubGlobal("fetch", fetcher);
    const { loadBundledChartSeed } = await import("./chartSeed");
    expect(fetcher).not.toHaveBeenCalled();
    const first = loadBundledChartSeed();
    expect(loadBundledChartSeed()).toBe(first);
    expect(await first).toEqual(validateChartSnapshot(seed));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("rejects missing or invalid seed files and permits retry", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ invalid: true })).mockResolvedValueOnce(Response.json(seed));
    vi.stubGlobal("fetch", fetcher);
    const { loadBundledChartSeed } = await import("./chartSeed");
    await expect(loadBundledChartSeed()).rejects.toThrow("404");
    await expect(loadBundledChartSeed()).rejects.toThrow("invalid");
    expect((await loadBundledChartSeed()).symbol).toBe("UAMY");
  });
});
