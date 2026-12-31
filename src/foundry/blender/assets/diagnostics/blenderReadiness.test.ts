import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EffectCallback } from "react";
import { Object3D, PerspectiveCamera, Scene, type WebGLRenderer } from "three";
import type { BlenderAsset } from "../loader/blenderAssets";

const hooks = vi.hoisted(() => ({
  effect: undefined as EffectCallback | undefined,
  frame: undefined as (() => void) | undefined,
  priority: 0,
  runtime: {} as unknown,
  reportReady: vi.fn(), stage: vi.fn(),
}));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  useRef: (value: unknown) => ({ current: value }),
  useEffect: (effect: EffectCallback) => { hooks.effect = effect; },
}));
vi.mock("@react-three/fiber", () => ({
  Canvas: () => null,
  useThree: () => hooks.runtime,
  useFrame: (callback: () => void, priority: number) => { hooks.frame = callback; hooks.priority = priority; },
}));
vi.mock("./blenderDiagnostics", async importOriginal => ({
  ...await importOriginal<typeof import("./blenderDiagnostics")>(),
  completeBlenderReport: hooks.reportReady,
  noteBlenderStage: hooks.stage,
}));
vi.mock("../../../startup/diagnostics/startupDiagnostics", () => ({
  startStartupStage: () => vi.fn(),
  measureStartupStage: (_stage: string, run: () => unknown) => run(),
}));

import { CompleteFrame } from "../../scene/BlenderFoundryScene";
import { BlenderStartupError } from "./blenderDiagnostics";

let cleanup: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  hooks.effect = undefined; hooks.frame = undefined; hooks.priority = 0;
  hooks.reportReady.mockClear(); hooks.stage.mockClear(); cleanup = undefined;
});
afterEach(() => { cleanup?.(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function setup() {
  let resolve!: () => void, reject!: (error: unknown) => void;
  const compilation = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
  const previousShaderError = vi.fn();
  const domElement = new EventTarget();
  const removed = vi.spyOn(domElement, "removeEventListener");
  const gl = {
    debug: { onShaderError: previousShaderError as WebGLRenderer["debug"]["onShaderError"] },
    domElement,
    compileAsync: vi.fn(() => compilation), render: vi.fn(),
  };
  const scene = new Scene(), camera = new PerspectiveCamera(), invalidate = vi.fn();
  const future = new Object3D(); future.visible = false; scene.add(future);
  const asset = { index: { objects: [future] } } as unknown as BlenderAsset;
  const onReady = vi.fn(), onFailure = vi.fn();
  hooks.runtime = { gl, scene, camera, invalidate };
  const mount = () => {
    CompleteFrame({ asset, onReady, onFailure });
    const result = hooks.effect?.();
    cleanup = typeof result === "function" ? result : undefined;
  };
  return { gl, scene, camera, future, mount, resolve, reject, onReady, onFailure, invalidate, previousShaderError, removed };
}
async function settle() { await Promise.resolve(); await Promise.resolve(); }
const frame = () => hooks.frame?.();

describe("Blender shader and complete-frame readiness", () => {
  it("compiles future materials but reveals only after two successful frame callbacks", async () => {
    const state = setup();
    state.gl.compileAsync.mockImplementation(() => { expect(state.future.visible).toBe(true); return new Promise<void>(resolve => { state.resolve = resolve; }); });
    state.mount();
    expect(hooks.priority).toBe(1); // Own rendering so no uncompiled frame leaks.
    expect(state.future.visible).toBe(false);
    frame(); expect(state.gl.render).not.toHaveBeenCalled();
    expect(state.onReady).not.toHaveBeenCalled();
    state.resolve(); await settle();
    expect(vi.getTimerCount()).toBe(0);
    expect(state.invalidate).toHaveBeenCalledOnce();
    frame();
    expect(state.gl.render).toHaveBeenCalledExactlyOnceWith(state.scene, state.camera);
    expect(state.invalidate).toHaveBeenCalledTimes(2);
    expect(state.onReady).not.toHaveBeenCalled(); expect(hooks.reportReady).not.toHaveBeenCalled();
    frame();
    expect(state.gl.render).toHaveBeenCalledTimes(2);
    expect(hooks.reportReady).toHaveBeenCalledOnce(); expect(state.onReady).toHaveBeenCalledOnce();
    expect(hooks.reportReady.mock.invocationCallOrder[0]).toBeLessThan(state.onReady.mock.invocationCallOrder[0]);
    expect(state.gl.render.mock.invocationCallOrder[1]).toBeLessThan(state.onReady.mock.invocationCallOrder[0]);
    frame(); expect(state.onReady).toHaveBeenCalledOnce();
    expect(state.onFailure).not.toHaveBeenCalled();
  });

  it("keeps the 45-second shader watchdog (V15) and never reveals a late completion", async () => {
    const state = setup(); state.mount();
    await vi.advanceTimersByTimeAsync(44_999);
    expect(state.onFailure).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(state.onFailure).toHaveBeenCalledOnce();
    expect(state.onFailure.mock.calls[0][0]).toMatchObject({ stage: "shader-compile", details: { timeoutMs: 45_000 } });
    state.resolve(); await settle(); frame(); frame();
    expect(state.gl.render).not.toHaveBeenCalled(); expect(state.onReady).not.toHaveBeenCalled();
    expect(state.invalidate).not.toHaveBeenCalled();
  });

  it.each(["rejection", "synchronous throw"])("preserves the shader cause on %s", async kind => {
    const state = setup(), cause = new Error("driver compile failure");
    if (kind === "synchronous throw") state.gl.compileAsync.mockImplementation(() => { throw cause; });
    state.mount();
    if (kind === "rejection") state.reject(cause);
    await settle();
    const error = state.onFailure.mock.calls[0][0];
    expect(error).toBeInstanceOf(BlenderStartupError);
    expect(error.stage).toBe("shader-compile"); expect(error.cause).toBe(cause);
    expect(vi.getTimerCount()).toBe(0); expect(state.future.visible).toBe(false);
    frame(); expect(state.gl.render).not.toHaveBeenCalled(); expect(state.onReady).not.toHaveBeenCalled();
  });

  it("captures bounded shader link logs and blocks a later nominal compile completion", async () => {
    const state = setup(); state.mount();
    const context = { getProgramInfoLog: () => "link failed", getShaderInfoLog: () => "shader detail ".repeat(500) };
    const onShaderError = state.gl.debug.onShaderError;
    type Program = Parameters<NonNullable<typeof onShaderError>>[1];
    onShaderError?.(context as unknown as WebGL2RenderingContext, {} as Program, {} as WebGLShader, {} as WebGLShader);
    const error = state.onFailure.mock.calls[0][0] as BlenderStartupError;
    expect(error.stage).toBe("shader-compile"); expect(error.details?.programLog).toBe("link failed");
    expect((error.details?.vertexLog as string).length).toBeLessThanOrEqual(3000);
    expect((error.details?.fragmentLog as string).length).toBeLessThanOrEqual(3000);
    state.resolve(); await settle(); frame(); frame();
    expect(state.onReady).not.toHaveBeenCalled(); expect(state.gl.render).not.toHaveBeenCalled();
  });

  it("reports context loss once and keeps the veil up", async () => {
    const state = setup(); state.mount();
    state.gl.domElement.dispatchEvent(new Event("webglcontextlost"));
    state.gl.domElement.dispatchEvent(new Event("webglcontextlost"));
    expect(state.onFailure).toHaveBeenCalledOnce();
    expect(state.onFailure.mock.calls[0][0]).toMatchObject({ stage: "canvas-create", message: "Blender WebGL context was lost" });
    state.resolve(); await settle(); frame();
    expect(state.onReady).not.toHaveBeenCalled(); expect(state.gl.render).not.toHaveBeenCalled();
  });

  it.each([1, 2])("does not reveal when draw %i throws", async draw => {
    const state = setup(), cause = new Error("draw failed"); state.mount();
    if (draw === 2) state.gl.render.mockImplementationOnce(() => undefined);
    state.gl.render.mockImplementationOnce(() => { throw cause; });
    state.resolve(); await settle(); frame(); frame(); frame();
    expect(state.gl.render).toHaveBeenCalledTimes(draw);
    expect(state.onFailure).toHaveBeenCalledOnce();
    expect(state.onFailure.mock.calls[0][0]).toMatchObject({ stage: "first-frame", cause });
    expect(state.onReady).not.toHaveBeenCalled(); expect(hooks.reportReady).not.toHaveBeenCalled();
  });

  it("restores the shader hook and removes the watchdog and context listener on unmount", async () => {
    const state = setup(); state.mount();
    expect(state.gl.debug.onShaderError).not.toBe(state.previousShaderError);
    cleanup?.(); cleanup = undefined;
    expect(state.gl.debug.onShaderError).toBe(state.previousShaderError);
    expect(state.removed).toHaveBeenCalledWith("webglcontextlost", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
    state.gl.domElement.dispatchEvent(new Event("webglcontextlost"));
    state.reject(new Error("late aborted shader")); await settle();
    expect(state.onFailure).not.toHaveBeenCalled(); expect(state.onReady).not.toHaveBeenCalled();
    expect(state.invalidate).not.toHaveBeenCalled();
  });
});
