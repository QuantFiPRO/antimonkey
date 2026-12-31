import { readFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { afterEach, expect, it, vi } from "vitest";
import { LoadingManager, Mesh, Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import config from "../../../../../src-tauri/tauri.conf.json";
import { disposeBlenderScene } from "../../scene/blenderScene";
import { testTimeout } from "../../../../shared/support/lib/testTimeout";

afterEach(() => vi.unstubAllGlobals());

it("decodes the shipped Blender model's textures through the native blob-fetch policy", async () => {
  const file = readFileSync(new URL("../../../assets/thompson-falls-v13.glb", import.meta.url));
  const binary = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const decoded = new Set<unknown>();
  const pixels = createCanvas(1, 1).getContext("2d");
  // CPU pixel decoding only. Use the real Three ImageBitmapLoader transport;
  // no loadTexture stub, browser, WebView, GPU or app window is involved.
  vi.stubGlobal("self", { URL });
  vi.stubGlobal("createImageBitmap", async (blob: Blob) => {
    const image = await loadImage(Buffer.from(await blob.arrayBuffer()));
    expect(image.width).toBeGreaterThan(0);
    expect(image.height).toBeGreaterThan(0);
    pixels.drawImage(image, 0, 0, 1, 1);
    pixels.getImageData(0, 0, 1, 1); // Force pixel decoding, not just image-header inspection.
    decoded.add(image);
    return image;
  });
  const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.protocol).toBe("blob:");
    if (!config.app.security.csp["connect-src"].split(/\s+/).includes("blob:")) {
      return Promise.reject(new TypeError("Native connect-src blocked an embedded Blender texture"));
    }
    return nativeFetch(input, init);
  });
  vi.stubGlobal("fetch", fetcher);
  const failures: string[] = [], manager = new LoadingManager();
  manager.onError = url => { failures.push(url); };
  const { scene } = await new GLTFLoader(manager).parseAsync(binary, "");
  try {
    const textures = new Set<Texture>();
    scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      }
    });
    expect(failures).toEqual([]);
    expect(fetcher).toHaveBeenCalled();
    expect(decoded.size).toBeGreaterThan(0);
    expect(textures.size).toBeGreaterThan(0);
    for (const texture of textures) expect(decoded.has(texture.source.data), texture.name).toBe(true);
  } finally { disposeBlenderScene(scene); }
}, testTimeout(20_000));
