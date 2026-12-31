/** A bounded working set: idle pages or the four surfaces of one physical turn. */
export class PageTextureResidency<Key, Resource> {
  readonly resources = new Map<Key, Resource>();
  private revision = 0;
  private closed = false;
  private serial: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly create: (key: Key) => Promise<Resource>,
    private readonly release: (resource: Resource) => void,
    readonly capacity = 4,
  ) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error("Invalid page texture capacity.");
  }

  /**
   * Newer requests supersede queued work. Old maps are evicted before new
   * allocation, and the missing pages of one working set rasterise together.
   */
  ensure(keys: readonly Key[]): Promise<boolean> {
    const wanted = new Set(keys);
    if (wanted.size > this.capacity) return Promise.reject(new Error("A page turn exceeds its bounded texture working set."));
    if (this.closed) return Promise.resolve(false);
    const revision = ++this.revision;
    return this.enqueue(async () => {
      if (this.closed || revision !== this.revision) return false;
      for (const [key, resource] of this.resources) {
        if (!wanted.has(key)) { this.resources.delete(key); this.release(resource); }
      }
      const missing = [...wanted].filter(key => !this.resources.has(key));
      const results = await Promise.allSettled(missing.map(key => this.create(key)));
      const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      const superseded = this.closed || revision !== this.revision;
      results.forEach((result, index) => {
        if (result.status !== "fulfilled") return;
        if (failure || superseded) this.release(result.value);
        else this.resources.set(missing[index], result.value);
      });
      if (failure) throw failure.reason;
      return !superseded;
    });
  }

  /**
   * Regenerate every resident page in place, one page at a time, after the
   * raster size changes. The old map stays visible until its replacement
   * exists, so at most one extra page is ever allocated. A newer `ensure`
   * supersedes the remaining work; already-replaced pages are kept.
   */
  refreshAll(): Promise<boolean> {
    return this.refresh([...this.resources.keys()]);
  }

  /** Regenerate the named resident pages in place, as when their printed content changes. */
  refresh(keys: readonly Key[]): Promise<boolean> {
    if (this.closed) return Promise.resolve(false);
    const revision = ++this.revision;
    return this.enqueue(async () => {
      for (const key of keys) {
        if (this.closed || revision !== this.revision) return false;
        if (!this.resources.has(key)) continue;
        const replacement = await this.create(key);
        if (this.closed || revision !== this.revision || !this.resources.has(key)) { this.release(replacement); return false; }
        const previous = this.resources.get(key)!;
        this.resources.set(key, replacement);
        this.release(previous);
      }
      return true;
    });
  }

  has(keys: readonly Key[]): boolean { return keys.every(key => this.resources.has(key)); }

  dispose(): void {
    if (this.closed) return;
    this.closed = true; ++this.revision;
    for (const resource of this.resources.values()) this.release(resource);
    this.resources.clear();
  }

  private enqueue(work: () => Promise<boolean>): Promise<boolean> {
    const task = this.serial.then(work);
    // One failed raster must not poison subsequent requests or resource cleanup.
    this.serial = task.catch(() => undefined);
    return task;
  }
}

export type PageTextureQuality = "compact" | "desktop" | "print";
export interface PageTextureResolution { width: number; height: number; rgba8Bytes: number; mipmappedBytes: number }

const TIER_WIDTH = { compact: 1024, desktop: 2048, print: 2560 } as const;
/** Texels per device pixel across the page. Mip level 0 stays in use at rest. */
export const PAGE_TEXTURE_OVERSAMPLE = 1.25;
const MINIMUM_WIDTH = 512;

/**
 * Raster size for a page. With the page's on-screen device-pixel width the
 * raster matches the display (about 1.25 texels per pixel), so the browser's
 * own font rasteriser shapes glyphs near final size instead of the GPU
 * minifying a 2048-wide map four or five times. The tier is a ceiling.
 */
export function pageTextureResolution(quality: PageTextureQuality = "desktop", maximumTextureSize = 4096, pageDevicePixels?: number): PageTextureResolution {
  if (!Number.isFinite(maximumTextureSize) || maximumTextureSize < 1) throw new Error("Invalid device texture limit.");
  const ceiling = TIER_WIDTH[quality];
  let width = pageDevicePixels !== undefined && Number.isFinite(pageDevicePixels) && pageDevicePixels > 0
    ? Math.min(ceiling, Math.max(MINIMUM_WIDTH, Math.ceil(pageDevicePixels * PAGE_TEXTURE_OVERSAMPLE / 64) * 64))
    : ceiling;
  let height = Math.round(width * 3584 / 2560);
  const scale = Math.min(1, Math.floor(maximumTextureSize) / height);
  width = Math.max(1, Math.floor(width * scale)); height = Math.max(1, Math.floor(height * scale));
  const rgba8Bytes = width * height * 4;
  return { width, height, rgba8Bytes, mipmappedBytes: Math.ceil(rgba8Bytes * 4 / 3) };
}

/**
 * Mip LOD bias that samples level 0 for a resting page: the raster is about
 * 1.25 texels per device pixel, so the bias cancels that minification.
 */
export function restingLodBias(resolution: PageTextureResolution, pageDevicePixels: number): number {
  if (!(pageDevicePixels > 0)) return 0;
  return Math.max(-1, Math.min(0, -Math.log2(resolution.width / pageDevicePixels)));
}

/** Re-rasterize only when the display size moved the raster by more than a tenth. */
export function resolutionChanged(current: PageTextureResolution, next: PageTextureResolution): boolean {
  return Math.abs(next.width - current.width) / current.width > .1;
}
