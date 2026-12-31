import { afterEach, describe, expect, it, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { Texture } from "three";
import { repairOcclusionTexture } from "./blenderOcclusionTexture";

const footprints = { vacated: [[[0, 0], [4, 0], [4, 4], [0, 4]]], occupied: [] };
function bitmap() {
  const source = createCanvas(16, 16), context = source.getContext("2d");
  context.fillStyle = "#808080"; context.fillRect(0, 0, 16, 16);
  return Object.assign(source, { close: vi.fn() });
}
afterEach(() => { vi.unstubAllGlobals(); });

describe("ground occlusion repair", () => {
  it("keeps the exported map and never throws when no canvas can read it back", () => {
    const image = bitmap(), texture = new Texture(image as unknown as HTMLCanvasElement);
    const version = texture.version;
    const broken = () => ({ getContext: () => ({ drawImage: () => { throw new DOMException("The object is in an invalid state.", "InvalidStateError"); } }) });
    vi.stubGlobal("document", { createElement: broken });
    vi.stubGlobal("OffscreenCanvas", class { constructor() { return broken(); } });
    expect(repairOcclusionTexture(texture, footprints)).toBe(false);
    expect(texture.image).toBe(image);
    expect(image.close).not.toHaveBeenCalled();
    expect(texture.version).toBe(version);
  });
  it("falls through to the next canvas when the first one fails", () => {
    const image = bitmap(), texture = new Texture(image as unknown as HTMLCanvasElement);
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
    vi.stubGlobal("OffscreenCanvas", class { constructor(width: number, height: number) { return createCanvas(width, height); } });
    expect(repairOcclusionTexture(texture, footprints)).toBe(true);
    expect(texture.image).not.toBe(image);
    expect((texture.image as { width: number }).width).toBe(16);
    expect(image.close).toHaveBeenCalledOnce();
  });
  it("prefers a page canvas over an OffscreenCanvas", () => {
    const image = bitmap(), texture = new Texture(image as unknown as HTMLCanvasElement);
    const offscreen = vi.fn();
    vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
    vi.stubGlobal("OffscreenCanvas", class { constructor() { offscreen(); return createCanvas(1, 1); } });
    expect(repairOcclusionTexture(texture, footprints)).toBe(true);
    expect(offscreen).not.toHaveBeenCalled();
  });
});
