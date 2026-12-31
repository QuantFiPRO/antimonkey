import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterLoaderPaint, prepareLandscape, yieldStartupTask } from "./startup";
import scene from "../procedural/scene/ProceduralFoundryScene.tsx?raw";
import experience from "../ui/screens/FoundryExperience.tsx?raw";
import workerSource from "../procedural/landscape/worker/landscape.worker.ts?raw";

const fallback = vi.hoisted(() => ({ build: vi.fn(async (yieldStage: () => Promise<void>) => { await yieldStage(); return { fallback: true }; }) }));
const hydration = vi.hoisted(() => ({ install: vi.fn() }));
vi.mock("../procedural/landscape/worker/landscapePreparation", () => ({ buildLandscapeData: fallback.build }));
vi.mock("../procedural/terrain/terrain", () => ({ installTerrainCache: hydration.install }));

let frames: Map<number, FrameRequestCallback>, nextFrame: number;
const workers: FakeWorker[] = [];
class FakeWorker {
  onmessage?: (event: { data: unknown }) => void;
  onerror?: (event: { preventDefault(): void }) => void;
  onmessageerror?: () => void;
  terminate = vi.fn();
  constructor(public url: URL, public options: WorkerOptions) { workers.push(this); }
}
async function paint() {
  for (let i = 0; i < 2; i++) {
    const pending = [...frames.values()]; frames.clear(); pending.forEach(frame => frame(i * 16));
  }
  await vi.runOnlyPendingTimersAsync();
}
beforeEach(() => {
  vi.useFakeTimers(); frames = new Map(); nextFrame = 0; workers.length = 0; fallback.build.mockClear(); hydration.install.mockReset();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("Foundry startup scheduling", () => {
  it("yields fallback batches to a task without creating another animation loop", async () => {
    const done = vi.fn(), controller = new AbortController();
    const task = yieldStartupTask(controller.signal).then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled(); expect(frames.size).toBe(0);
    await vi.runOnlyPendingTimersAsync(); await task;
    expect(done).toHaveBeenCalledOnce();
  });
  it("cancels a queued fallback task", async () => {
    const controller = new AbortController(), task = yieldStartupTask(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    controller.abort(); await rejection;
    expect(vi.getTimerCount()).toBe(0);
  });
  it("waits for two paint opportunities and a following task before expensive work", async () => {
    const done = vi.fn(), controller = new AbortController();
    const task = afterLoaderPaint(controller.signal).then(done);
    expect(done).not.toHaveBeenCalled(); expect(frames.size).toBe(1);
    const first = [...frames.values()][0]; frames.clear(); first(0);
    await Promise.resolve(); expect(done).not.toHaveBeenCalled();
    const second = [...frames.values()][0]; frames.clear(); second(16);
    await Promise.resolve(); expect(done).not.toHaveBeenCalled();
    await vi.runOnlyPendingTimersAsync(); await task;
    expect(done).toHaveBeenCalledOnce();
  });
  it.each(["before paint", "between paints", "after paints"])("cancels scheduled startup %s", async stage => {
    const controller = new AbortController(), task = afterLoaderPaint(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    if (stage !== "before paint") { const first = [...frames.values()][0]; frames.clear(); first(0); }
    if (stage === "after paints") { const second = [...frames.values()][0]; frames.clear(); second(16); }
    controller.abort(); await rejection;
    expect(frames.size).toBe(0); expect(vi.getTimerCount()).toBe(0);
  });
  it("starts a module worker only after paint and terminates it after receiving the complete payload", async () => {
    const task = prepareLandscape(new AbortController().signal);
    expect(workers).toHaveLength(0);
    await paint();
    expect(workers).toHaveLength(1);
    expect(workers[0].url.pathname).toContain("landscape.worker.ts");
    expect(workers[0].options.type).toBe("module");
    const ground = { prepared: true };
    workers[0].onmessage?.({ data: { data: { complete: true, ground } } });
    await Promise.resolve();
    expect(hydration.install).not.toHaveBeenCalled();
    await paint();
    await expect(task).resolves.toEqual({ complete: true, ground });
    expect(hydration.install).toHaveBeenCalledWith(ground);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(fallback.build).not.toHaveBeenCalled();
  });
  it("terminates CPU preparation on navigation without falling back or updating the scene", async () => {
    const controller = new AbortController(), task = prepareLandscape(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    await paint(); controller.abort(); await rejection;
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(fallback.build).not.toHaveBeenCalled();
  });
  it("cancels after worker completion without installing data or mounting a scene", async () => {
    const controller = new AbortController(), task = prepareLandscape(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    await paint();
    workers[0].onmessage?.({ data: { data: { ground: { prepared: true } } } });
    await Promise.resolve(); controller.abort(); await rejection;
    expect(hydration.install).not.toHaveBeenCalled();
    expect(fallback.build).not.toHaveBeenCalled();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });
  it("yields between fallback stages when workers are blocked", async () => {
    const task = prepareLandscape(new AbortController().signal);
    await paint();
    workers[0].onerror?.({ preventDefault: vi.fn() });
    // Flush the async module import before driving the fallback's paint yield.
    await vi.waitFor(() => expect(fallback.build).toHaveBeenCalledOnce());
    await paint();
    await expect(task).resolves.toEqual({ fallback: true });
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });
  it.each(["incomplete", "transfer"])("cleans the worker and retains complete fallback preparation after %s failure", async failure => {
    const task = prepareLandscape(new AbortController().signal);
    await paint();
    if (failure === "incomplete") workers[0].onmessage?.({ data: {} });
    else workers[0].onmessageerror?.();
    await vi.waitFor(() => expect(fallback.build).toHaveBeenCalledOnce());
    await vi.runOnlyPendingTimersAsync();
    await expect(task).resolves.toEqual({ fallback: true });
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers[0].onmessage).toBeNull();
    expect(workers[0].onerror).toBeNull();
    expect(workers[0].onmessageerror).toBeNull();
    expect(hydration.install).not.toHaveBeenCalled();
  });
  it("does not expose a rejected terrain cache to the scene", async () => {
    hydration.install.mockImplementationOnce(() => { throw new Error("Invalid terrain cache"); });
    const task = prepareLandscape(new AbortController().signal);
    await paint();
    workers[0].onmessage?.({ data: { data: { ground: { broken: true } } } });
    await Promise.resolve(); await paint();
    await vi.waitFor(() => expect(fallback.build).toHaveBeenCalledOnce());
    await vi.runOnlyPendingTimersAsync();
    await expect(task).resolves.toEqual({ fallback: true });
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });
  it("keeps all scene content behind the existing compilation and presented-frame gate", () => {
    expect(scene).toContain('return landscape ? <PreparedScene');
    expect(scene).toContain('gl.compileAsync(scene, camera)');
    expect(scene).toContain('if (++frames.current === 1)');
    expect(scene).toContain('if (compiled.current) gl.render(scene, camera)');
    expect(experience).toContain('!ready && <motion.div key="veil"');
    expect(workerSource).toContain('buildLandscapeData(undefined,');
    expect(workerSource).not.toContain('WebGLRenderer');
  });
});
