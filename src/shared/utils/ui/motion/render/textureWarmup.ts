import type { Object3D, Texture, WebGLRenderer } from "three";

const isImageTexture = (value: unknown): value is Texture =>
  !!value && !!(value as Texture).isTexture && !(value as { isRenderTargetTexture?: boolean }).isRenderTargetTexture;

/** Every image texture referenced by a material under `root` (hidden objects included), plus a scene's background map. */
export function materialTextures(root: Object3D): Set<Texture> {
  const textures = new Set<Texture>();
  const background = (root as { background?: unknown }).background;
  if (isImageTexture(background)) textures.add(background);
  root.traverse(node => {
    const material = (node as { material?: unknown }).material;
    if (!material) return;
    for (const entry of Array.isArray(material) ? material : [material]) {
      for (const value of Object.values(entry as object)) {
        if (isImageTexture(value)) textures.add(value);
      }
    }
  });
  return textures;
}

/** Bytes of texel data uploaded per task before yielding (about one 2048² RGBA map). */
export const TEXTURE_UPLOAD_SLICE_BYTES = 16 * 2 ** 20;

function textureBytes(texture: Texture): number {
  const image = texture.image as { width?: number; height?: number; depth?: number } | null | undefined;
  const width = image?.width ?? 0, height = image?.height ?? 0, depth = image?.depth ?? 1;
  return width > 0 && height > 0 ? width * height * depth * 4 : 4 * 2 ** 20;
}

/**
 * Upload textures to the GPU a slice per task instead of all inside the first
 * render. Each slice ends with a task boundary, so the GPU process can present
 * frames — including the worker-drawn loading orb — between uploads rather
 * than after one long stall. Calls `done` synchronously when there is nothing
 * to upload, and stops early (still calling `done`) once `live()` is false;
 * the caller re-checks its own state. Returns a cancel function.
 */
export function uploadTexturesInSlices(
  renderer: Pick<WebGLRenderer, "initTexture">,
  textures: Iterable<Texture>,
  done: () => void,
  { live = () => true, sliceBytes = TEXTURE_UPLOAD_SLICE_BYTES }: { live?: () => boolean; sliceBytes?: number } = {},
): () => void {
  const queue = [...textures].filter(texture => texture.image && texture.version > 0);
  let timer: ReturnType<typeof setTimeout> | undefined, finished = false;
  const finish = () => { if (!finished) { finished = true; done(); } };
  const slice = () => {
    timer = undefined;
    let budget = sliceBytes;
    while (queue.length && budget > 0) {
      if (!live()) { finish(); return; }
      const texture = queue.shift()!;
      budget -= textureBytes(texture);
      // A texture that cannot upload now will upload, or report, in the first render.
      try { renderer.initTexture(texture); } catch { /* Expected fallback: The first render retries the speculative texture upload. */ }
    }
    if (queue.length && live()) timer = setTimeout(slice, 0);
    else finish();
  };
  if (!queue.length) finish(); else slice();
  return () => { if (timer !== undefined) clearTimeout(timer); timer = undefined; finished = true; };
}
