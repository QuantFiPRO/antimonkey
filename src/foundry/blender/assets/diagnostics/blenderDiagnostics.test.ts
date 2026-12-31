import { afterEach, describe, expect, it, vi } from "vitest";
import { beginBlenderReport, blenderStage, BlenderStartupError, completeBlenderReport, failBlenderReport, noteBlenderStage, readBlenderReport } from "./blenderDiagnostics";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("actionable Blender fallback evidence", () => {
  it("retains the actual failure stage, message and packaged URL without query data", async () => {
    const save = vi.fn(); vi.stubGlobal("localStorage", { setItem: save }); vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("location", { href: "http://tauri.localhost/index.html#foundry" });
    beginBlenderReport("/assets/facility.glb?token=private#extra");
    let caught: unknown;
    try { await blenderStage("glb-preflight", async () => { throw new Error("Invalid Foundry GLB header"); }, { bytes: 140 }); } catch (error) { caught = error; }
    const failure = failBlenderReport(caught, "scene-mount");
    expect(failure).toMatchObject({ stage: "glb-preflight", message: "Invalid Foundry GLB header", details: { bytes: 140 } });
    expect(readBlenderReport()).toMatchObject({ status: "failed", assetUrl: "http://tauri.localhost/assets/facility.glb" });
    expect(save).toHaveBeenCalledOnce(); expect(console.error).toHaveBeenCalledOnce();
    failBlenderReport(new Error("outer boundary"));
    expect(readBlenderReport()?.failure).toEqual(failure); expect(console.error).toHaveBeenCalledOnce();
    expect(JSON.stringify(readBlenderReport())).not.toContain("token=private");
  });
  it("records a successful complete frame without labeling intentional rollback as a failure", () => {
    vi.stubGlobal("localStorage", { setItem: vi.fn() });
    beginBlenderReport(); noteBlenderStage("shader-compile"); noteBlenderStage("first-frame"); completeBlenderReport();
    expect(readBlenderReport()).toMatchObject({ status: "ready" });
    expect(readBlenderReport()?.failure).toBeUndefined();
  });
  it("keeps cancellation distinct from startup failures and bounds driver logs", async () => {
    beginBlenderReport(); const aborted = new DOMException("Navigated away", "AbortError");
    await expect(blenderStage("gltf-parse", async () => { throw aborted; })).rejects.toBe(aborted);
    expect(readBlenderReport()?.failure).toBeUndefined();
    const error = new BlenderStartupError("shader-compile", new Error("Driver compilation failed"), { log: "x".repeat(9000) });
    expect(error.details?.log).toHaveLength(3000);
    for (let i = 0; i < 60; i++) noteBlenderStage("asset-fetch");
    expect(readBlenderReport()?.stages).toHaveLength(32);
  });
});
