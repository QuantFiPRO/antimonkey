import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { assetTaskYield, loadBlenderAssets } from "./blenderAssets";
import { disposeBlenderScene, EXPANSION_V11 } from "../../scene/blenderScene";
import { readBlenderReport } from "../diagnostics/blenderDiagnostics";

let frames: Map<number, FrameRequestCallback>, nextFrame = 0;
const workers: FakeWorker[] = [];
class FakeWorker {
  onmessage?: (event: { data: unknown }) => void;
  onerror?: (event: { preventDefault(): void }) => void;
  onmessageerror?: () => void;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor(public url: URL, public options: WorkerOptions) { workers.push(this); }
}
async function paint() {
  for (let i = 0; i < 2; i++) { const pending = [...frames.values()]; frames.clear(); pending.forEach(frame => frame(i * 16)); }
  await vi.runOnlyPendingTimersAsync();
}
beforeEach(() => {
  vi.useFakeTimers(); frames = new Map(); nextFrame = 0; workers.length = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("location", { href: "https://antimonkey.example/foundry" });
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function parsedFixture() {
  const scene = new Group(), root = new Group(), roof = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  root.name = "EXPANSION_51x36_5m_APPROX"; root.position.set(...EXPANSION_V11.position); root.rotation.y = EXPANSION_V11.yaw;
  root.userData.foundryZone = "smelting"; roof.userData.foundryZone = "legacy"; roof.userData.foundryRoof = true;
  // Two exported far-LOD conifers: the loader refuses an environment without its forest.
  const trees = new InstancedMesh(new BoxGeometry(1, 14, 1), new MeshStandardMaterial({ name: "V8_OriginalConifer_Impostor_MASK" }), 2);
  trees.userData = { foundryPhase: "static", foundryVegetation: true, foundryLod: "far", foundryTreeVariant: 0 };
  scene.add(root, roof, trees);
  return { scene, roof, gltf: { scene } as unknown as GLTF };
}

describe("Blender loader lifetime and paint scheduling", () => {
  it("waits for the orb to paint before starting its one asset worker", async () => {
    const controller = new AbortController(), task = loadBlenderAssets(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    expect(workers).toHaveLength(0);
    await paint();
    expect(workers).toHaveLength(1);
    expect(workers[0].options.type).toBe("module");
    expect(workers[0].url.pathname).toContain("blenderAssets.worker.ts");
    expect(workers[0].postMessage).toHaveBeenCalledOnce();
    controller.abort(); await rejection;
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects an invalid asset for rollback without downloading another environment", async () => {
    const task = loadBlenderAssets(new AbortController().signal);
    const rejection = expect(task).rejects.toMatchObject({ stage: "glb-preflight", message: "Invalid Foundry GLB header" });
    await paint();
    workers[0].onmessage?.({ data: { stage: "glb-preflight", error: "Invalid Foundry GLB header" } });
    await rejection;
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("resolves the bundled model under the Windows document origin and keeps progress messages alive", async () => {
    vi.stubGlobal("location", { href: "http://tauri.localhost/index.html#foundry" });
    const controller = new AbortController(), task = loadBlenderAssets(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    await paint();
    const requested = new URL(workers[0].postMessage.mock.calls[0][0].url);
    expect(requested.origin).toBe("http://tauri.localhost");
    expect(requested.pathname).toContain("thompson-falls-v13.glb");
    expect(requested.hash).toBe("");
    workers[0].onmessage?.({ data: { progress: { stage: "asset-fetch", details: { status: 200 } } } });
    expect(workers[0].terminate).not.toHaveBeenCalled();
    expect(readBlenderReport()?.stages.at(-1)).toMatchObject({ stage: "asset-fetch", details: { status: 200 } });
    controller.abort(); await rejection;
  });
  it("preserves parser errors instead of collapsing them into an anonymous fallback", async () => {
    vi.spyOn(GLTFLoader.prototype, "parseAsync").mockRejectedValue(new Error("Unsupported model extension"));
    const task = loadBlenderAssets(new AbortController().signal);
    const rejection = expect(task).rejects.toMatchObject({ stage: "gltf-parse", message: "Unsupported model extension" });
    await paint();
    workers[0].onmessage?.({ data: { buffer: new ArrayBuffer(20), preflight: { bytes: 20 } } });
    await rejection;
  });
  it("rejects a resolved scene with an undecodable embedded texture and disposes its resources", async () => {
    const fixture = parsedFixture();
    const geometryDisposed = vi.spyOn(fixture.roof.geometry, "dispose");
    const materialDisposed = vi.spyOn(fixture.roof.material, "dispose");
    vi.spyOn(GLTFLoader.prototype, "parseAsync").mockImplementation(function (this: GLTFLoader) {
      // GLTFLoader may resolve its scene even after an image loader reports an error.
      this.manager.onError?.("blob:embedded-texture");
      return Promise.resolve(fixture.gltf);
    });
    const task = loadBlenderAssets(new AbortController().signal);
    const rejection = expect(task).rejects.toMatchObject({
      name: "BlenderStartupError", stage: "gltf-parse",
      message: "An embedded GLB texture could not be decoded; see the preceding Three.js resource error.",
    });
    await paint();
    workers[0].onmessage?.({ data: { buffer: new ArrayBuffer(20), preflight: { bytes: 20 } } });
    await rejection;
    expect(geometryDisposed).toHaveBeenCalledOnce();
    expect(materialDisposed).toHaveBeenCalledOnce();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(readBlenderReport()?.stages.some(entry => entry.stage === "scene-index" || entry.stage === "ready")).toBe(false);
  });
  it("uses the same bundled asset when worker policy requires a main-thread fetch", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 404 } as Response);
    const task = loadBlenderAssets(new AbortController().signal);
    const rejection = expect(task).rejects.toThrow("404");
    await paint();
    workers[0].onerror?.({ preventDefault: vi.fn() });
    await Promise.resolve(); await paint();
    await rejection;
    expect(workers).toHaveLength(1);
    expect(fetch).toHaveBeenCalledOnce();
    expect(vi.mocked(fetch).mock.calls[0][0]).toContain("thompson-falls-v13.glb");
  });
  it("cancels queued CPU work without leaving timers or a worker alive", async () => {
    const controller = new AbortController(), task = assetTaskYield(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    controller.abort(); await rejection;
    expect(vi.getTimerCount()).toBe(0);
    expect(workers).toHaveLength(0);
  });
  it("returns a complete indexed scene through the same worker/parse pipeline", async () => {
    const fixture = parsedFixture();
    const parse = vi.spyOn(GLTFLoader.prototype, "parseAsync").mockResolvedValue(fixture.gltf);
    const task = loadBlenderAssets(new AbortController().signal);
    await paint();
    workers[0].onmessage?.({ data: { buffer: new ArrayBuffer(20), preflight: { bytes: 20 } } });
    await vi.runAllTimersAsync();
    const asset = await task;
    expect(parse).toHaveBeenCalledOnce();
    expect(asset.scene).toBe(fixture.scene);
    expect(asset.index.zones.has("legacy")).toBe(true);
    expect(asset.index.zones.has("smelting")).toBe(true);
    expect(asset.index.roofs).toEqual([fixture.roof]);
    expect(asset.forest.trees).toHaveLength(2);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    disposeBlenderScene(asset.scene);
  });
  it("disposes a completed parse when navigation cancelled while decoding", async () => {
    const fixture = parsedFixture();
    let finish!: (gltf: GLTF) => void;
    vi.spyOn(GLTFLoader.prototype, "parseAsync").mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const disposed = vi.spyOn(fixture.roof.geometry, "dispose");
    const controller = new AbortController(), task = loadBlenderAssets(controller.signal);
    const rejection = expect(task).rejects.toMatchObject({ name: "AbortError" });
    await paint();
    workers[0].onmessage?.({ data: { buffer: new ArrayBuffer(20), preflight: { bytes: 20 } } });
    await vi.runAllTimersAsync();
    controller.abort(); finish(fixture.gltf);
    await rejection;
    expect(disposed).toHaveBeenCalledOnce();
  });
});
