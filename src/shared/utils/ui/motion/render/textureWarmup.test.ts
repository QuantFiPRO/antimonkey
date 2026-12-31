import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Texture, WebGLRenderTarget } from "three";
import { materialTextures, uploadTexturesInSlices } from "./textureWarmup";

const texture = (width: number, height: number) => {
  const map = new Texture({ width, height } as unknown as HTMLImageElement);
  map.needsUpdate = true;
  return map;
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("sliced texture uploads", () => {
  it("collects material maps under hidden objects and skips render-target textures", () => {
    const root = new Object3D(), hidden = new Object3D(); hidden.visible = false; root.add(hidden);
    const map = texture(4, 4), target = new WebGLRenderTarget(4, 4);
    hidden.add(new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ map, envMap: target.texture })));
    expect([...materialTextures(root)]).toEqual([map]);
  });

  it("finishes synchronously with nothing to upload", () => {
    const done = vi.fn(), renderer = { initTexture: vi.fn() };
    uploadTexturesInSlices(renderer, [new Texture()], done);
    expect(done).toHaveBeenCalledOnce(); expect(renderer.initTexture).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("uploads about one large map per task, yielding between slices", () => {
    const done = vi.fn(), renderer = { initTexture: vi.fn() };
    const maps = [texture(2048, 2048), texture(2048, 2048), texture(64, 64)];
    uploadTexturesInSlices(renderer, maps, done);
    expect(renderer.initTexture.mock.calls.map(call => call[0])).toEqual([maps[0]]);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersToNextTimer();
    expect(renderer.initTexture).toHaveBeenCalledTimes(2);
    vi.advanceTimersToNextTimer();
    expect(renderer.initTexture).toHaveBeenCalledTimes(3); expect(done).toHaveBeenCalledOnce();
  });

  it("stops when the caller is no longer live, and cancels pending slices", () => {
    let live = true;
    const done = vi.fn(), renderer = { initTexture: vi.fn() };
    uploadTexturesInSlices(renderer, [texture(2048, 2048), texture(2048, 2048)], done, { live: () => live });
    live = false; vi.runAllTimers();
    expect(renderer.initTexture).toHaveBeenCalledOnce(); expect(done).toHaveBeenCalledOnce();
    const cancelled = vi.fn();
    const cancel = uploadTexturesInSlices(renderer, [texture(2048, 2048), texture(2048, 2048)], cancelled);
    cancel(); vi.runAllTimers();
    expect(renderer.initTexture).toHaveBeenCalledTimes(2); expect(cancelled).not.toHaveBeenCalled();
  });
});
