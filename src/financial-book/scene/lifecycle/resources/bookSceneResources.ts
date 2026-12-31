import type { FinancialBookPrototypeProps, PageView } from "../../../presentation/surfaces/FinancialBookPrototype";
import type { PageTextureResolution } from "./textureResidency";
import {
  BufferGeometry,
  CanvasTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PMREMGenerator,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
} from "three";
import { FINANCIAL_BOOK_PAGES, type FinancialBookPageId } from "../../../edition/state/config";

export async function rasterCanvas(svg: string, width: number, height: number): Promise<HTMLCanvasElement> {
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    // The load event fires in a hidden or minimised window too, where decode() may wait.
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("Could not generate a financial page texture.")); image.src = url; });
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas page rendering is unavailable.");
    // The browser rasterises the vector page at about 1.25 texels per screen
    // pixel, so glyphs are shaped near their final size. Mipmaps serve only the
    // foreshortened turning sheet; at rest the shader biases toward level 0.
    context.drawImage(image, 0, 0, width, height);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}

export function canvasTexture(canvas: HTMLCanvasElement, anisotropy: number): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.flipY = false; texture.anisotropy = anisotropy;
  texture.generateMipmaps = true; texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter;
  return texture;
}

export const freeCanvas = (canvas: HTMLCanvasElement) => { canvas.width = 1; canvas.height = 1; };

/**
 * Compile, with KHR_parallel_shader_compile (`compileAsync`), the programs
 * `PMREMGenerator.fromScene` would otherwise link synchronously on first use:
 * the room's lit materials and PMREM's own blur and GGX filters. A synchronous
 * link blocks the GPU process, freezing every frame on screen, the loading
 * orb's included. They are prepared under a render target, as fromScene draws
 * them (linear output, no tone mapping), so its render reuses them. The blur
 * and GGX materials are three internals (r186); without them fromScene simply
 * compiles them itself, as before.
 */
export async function compileEnvironmentPrograms(renderer: WebGLRenderer, generator: PMREMGenerator, room: Object3D): Promise<void> {
  const internals = generator as unknown as {
    _setSize?: (cubeSize: number) => void; _allocateTargets?: () => WebGLRenderTarget;
    _blurMaterial?: Material | null; _ggxMaterial?: Material | null;
  };
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  const previous = renderer.getRenderTarget();
  const pending: Promise<unknown>[] = [];
  try {
    renderer.setRenderTarget(target);
    pending.push(renderer.compileAsync(room, new PerspectiveCamera(90, 1, .1, 100)));
    if (typeof internals._setSize === "function" && typeof internals._allocateTargets === "function") {
      // fromScene's default 256 cube: its targets (and filter materials) are then reused as-is.
      internals._setSize(256);
      internals._allocateTargets().dispose();
      const flat = new OrthographicCamera();
      for (const material of [internals._blurMaterial, internals._ggxMaterial]) {
        if (material) pending.push(renderer.compileAsync(new Mesh(new BufferGeometry(), material), flat));
      }
    }
  } finally { renderer.setRenderTarget(previous); }
  try { await Promise.all(pending); } finally { target.dispose(); }
}

export function disposeScene(root: Object3D, managedTextures: WeakSet<Texture> = new WeakSet()): void {
  const geometries = new Set<string>(), materials = new Set<string>(), textures = new Set<string>();
  const closedImages = new Set<object>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    if (!geometries.has(node.geometry.uuid)) { geometries.add(node.geometry.uuid); node.geometry.dispose(); }
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (materials.has(material.uuid)) continue;
      materials.add(material.uuid);
      for (const value of Object.values(material)) {
        if (value instanceof Texture && !textures.has(value.uuid) && !managedTextures.has(value)) {
          textures.add(value.uuid); value.dispose();
          const sourceImage = value.image;
          if (sourceImage && typeof sourceImage.close === "function" && !closedImages.has(sourceImage)) {
            closedImages.add(sourceImage); sourceImage.close();
          }
        }
      }
      material.dispose();
    }
  });
}

export const PAGE_TONE = new Map(FINANCIAL_BOOK_PAGES.map(page => [page.id, page.tone]));

/** Canvas memory kept for recently seen and upcoming pages, so turns back start at once. */
const RASTER_CACHE_BYTES = 96 * 2 ** 20;

export function createBookPageRasters(
  view: React.RefObject<PageView>,
  renderPage: FinancialBookPrototypeProps["renderPage"],
  currentResolution: () => PageTextureResolution,
) {
  // Rasters outlive their GPU maps in a small LRU of canvases: a page turned
  // away and back, or prefetched beside the open spread, uploads instantly.
  const rasterCache = new Map<string, HTMLCanvasElement>();
  let rasterBytes = 0;
  const rasterKey = (pageId: string) => {
    const resolution = currentResolution();
    return `${pageId}|${resolution.width}x${resolution.height}`;
  };
  const stash = (key: string, canvas: HTMLCanvasElement) => {
    if (rasterCache.has(key)) { freeCanvas(canvas); return; }
    rasterCache.set(key, canvas); rasterBytes += canvas.width * canvas.height * 4;
    for (const [oldKey, oldCanvas] of rasterCache) {
      if (rasterBytes <= RASTER_CACHE_BYTES) break;
      rasterCache.delete(oldKey); rasterBytes -= oldCanvas.width * oldCanvas.height * 4; freeCanvas(oldCanvas);
    }
  };
  // Page SVG (photograph preparation included) started before the renderer exists.
  const primed = new Map<string, Promise<string>>();
  const prime = (pageIds: readonly string[]) => {
    for (const pageId of pageIds) {
      if (primed.has(pageId)) continue;
      const svg = Promise.resolve().then(() => renderPage(pageId as FinancialBookPageId, { ...view.current }));
      svg.catch(() => undefined); primed.set(pageId, svg);
    }
  };
  const pageSvg = (pageId: string) => {
    const svg = primed.get(pageId);
    primed.delete(pageId);
    return svg ?? renderPage(pageId as FinancialBookPageId, { ...view.current });
  };
  const takeCanvas = async (pageId: string) => {
    const key = rasterKey(pageId), hit = rasterCache.get(key);
    if (hit) { rasterCache.delete(key); rasterBytes -= hit.width * hit.height * 4; return { key, canvas: hit }; }
    const { width, height } = currentResolution();
    return { key, canvas: await rasterCanvas(await pageSvg(pageId), width, height) };
  };
  const clear = () => {
    for (const canvas of rasterCache.values()) freeCanvas(canvas);
    rasterCache.clear(); primed.clear();
    rasterBytes = 0;
  };
  return { has: (key: string) => rasterCache.has(key), rasterKey, stash, takeCanvas, clear, prime };
}
