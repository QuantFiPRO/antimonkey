import { describe,expect,it } from "vitest";
import { CHART_RESOLUTIONS,emptyChartSnapshot,type ChartResolution } from "../../../../shared/utils/chart/series/chartSeries";
import { createChartRefreshCoordinator,saveOneDaySession,withStoredOneDaySession } from "./chartSeriesCache";
import { deferred } from "./storage/chartCacheTestFixtures";

describe("chart refresh coordinator", () => {
  it("accepts an all-tier batch before one coalesced heartbeat follow-up", async () => {
    const firstBatch = deferred();
    const started: ChartResolution[][] = [];
    const accepted: ChartResolution[][] = [];
    const coordinator = createChartRefreshCoordinator(async (resolutions, isCancelled) => {
      started.push([...resolutions]);
      if (started.length === 1) await firstBatch.promise;
      if (!isCancelled()) accepted.push([...resolutions]);
    });

    const idle = coordinator.request(CHART_RESOLUTIONS);
    void coordinator.request(["1m"]);
    void coordinator.request(["1m"]);
    void coordinator.request(["1m"]);

    expect(started).toEqual([CHART_RESOLUTIONS]);
    firstBatch.resolve();
    await idle;

    expect(started).toEqual([CHART_RESOLUTIONS, ["1m"]]);
    expect(accepted).toEqual([CHART_RESOLUTIONS, ["1m"]]);
  });

  it("runs tiers missing from an in-flight 1m batch after a manual all-tier request", async () => {
    const firstBatch = deferred();
    const started: ChartResolution[][] = [];
    const coordinator = createChartRefreshCoordinator(async (resolutions) => {
      started.push([...resolutions]);
      if (started.length === 1) await firstBatch.promise;
    });

    const idle = coordinator.request(["1m"]);
    void coordinator.request(CHART_RESOLUTIONS);

    expect(started).toEqual([["1m"]]);
    firstBatch.resolve();
    await idle;

    expect(started).toEqual([
      ["1m"],
      ["5m", "15m", "1h", "1d"],
    ]);
  });

  it("cancels publication without leaving the coordinator stuck", async () => {
    const firstBatch = deferred();
    const accepted: ChartResolution[][] = [];
    const coordinator = createChartRefreshCoordinator(async (resolutions, isCancelled) => {
      if (resolutions[0] === "1m") await firstBatch.promise;
      if (!isCancelled()) accepted.push([...resolutions]);
    });

    const cancelledRun = coordinator.request(["1m"]);
    coordinator.cancel();
    coordinator.resume();
    const resumedRun = coordinator.request(["5m"]);
    firstBatch.resolve();
    await Promise.all([cancelledRun, resumedRun]);

    expect(accepted).toEqual([["5m"]]);
  });
});

describe("stored 1D session", () => {
  function withMemoryStorage(run: () => void) {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value); },
        removeItem: (key: string) => { store.delete(key); },
      },
    });
    try {
      run();
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }
  const bar = (time: number) => ({ time, open: 4, high: 4.1, low: 3.9, close: 4, volume: 10 });

  it("round-trips the session into the first render's snapshot", () => {
    withMemoryStorage(() => {
      const session = [bar(1_000), bar(61_000), bar(121_000)];
      saveOneDaySession("UAMY", { resolution: "1m", bars: session, stale: false });
      const base = emptyChartSnapshot("UAMY", 5);
      base.tiers["1m"] = [bar(1_000)];
      const hydrated = withStoredOneDaySession(base, "UAMY");
      expect(hydrated.tiers["1m"].map((point) => point.time)).toEqual([1_000, 61_000, 121_000]);
      expect(hydrated.generatedAt).toBe(5);
    });
  });
  it("retains sparse source provenance through synchronous startup hydration", () => {
    withMemoryStorage(() => {
      const first = Date.parse("2026-10-14T08:00Z"), last = Date.parse("2026-10-14T13:30Z");
      saveOneDaySession("UAMY", { resolution: "1m", bars: [bar(first), bar(last)], stale: false }, true);
      const base = emptyChartSnapshot("UAMY", 5);
      base.tiers["1m"] = [bar(first), bar(first + 60_000), bar(last)];
      const hydrated = withStoredOneDaySession(base, "UAMY");
      expect(hydrated.tiers["1m"].map(b => b.time)).toEqual([first, last]);
      expect(hydrated.observedOneMinuteSessions).toEqual(["2026-10-14"]);
    });
  });

  it("ignores another symbol, a daily window and malformed bars", () => {
    withMemoryStorage(() => {
      const base = emptyChartSnapshot("UAMY", 5);
      saveOneDaySession("USAS", { resolution: "1m", bars: [bar(1), bar(2)], stale: false });
      expect(withStoredOneDaySession(base, "UAMY")).toBe(base);
      saveOneDaySession("UAMY", { resolution: "1d", bars: [bar(1), bar(2)], stale: false });
      expect(withStoredOneDaySession(base, "UAMY")).toBe(base);
      localStorage.setItem("antimonkey:chart-1d:UAMY", JSON.stringify({ symbol: "UAMY", resolution: "1m", bars: [{ time: "x" }, bar(2)] }));
      expect(withStoredOneDaySession(base, "UAMY")).toBe(base);
    });
  });

  it("falls back to the base snapshot when storage is unavailable", () => {
    const base = emptyChartSnapshot("UAMY", 5);
    expect(withStoredOneDaySession(base, "UAMY")).toBe(base);
  });
});
