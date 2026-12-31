import type { PagePhotograph } from "../../presentation/svg/renderPageSvg";
import { readCachedPhotograph, writeCachedPhotograph } from "./photographCache";

/** Emitted photograph inputs from either entry adapter; this module contains no private imports. */
export interface FinancialBookPhotographSource {
  imageId: string;
  /** Emitted asset URL (or an embedded image supplied by an offline renderer). */
  dataUri: string;
  requiredCrop?: readonly [number, number, number, number];
  compositionCrop?: readonly [number, number, number, number];
  gamma?: number;
}

/**
 * Prepared photographs by image and framing. Preparation decodes, crops and
 * tones a multi-megapixel original; a page that turns away and back, or a
 * prefetch, reuses the small finished JPEG instead of repeating that work.
 */
const prepared = new Map<string, Promise<PagePhotograph | undefined>>();

export function prepareBookPhotograph(source?: FinancialBookPhotographSource): Promise<PagePhotograph | undefined> {
  if (!source) return Promise.resolve(undefined);
  const key = `${source.imageId}|${source.requiredCrop ?? ""}|${source.compositionCrop ?? ""}|${source.gamma ?? 1}|${source.dataUri}`;
  let result = prepared.get(key);
  if (!result) {
    result = cachedOrPrepared(source, key);
    prepared.set(key, result);
    // A failed decode may succeed later; never cache it.
    void result.then(value => { if (!value) prepared.delete(key); });
  }
  return result;
}

/** A previous visit's finished JPEG, else a fresh preparation that is then kept. */
async function cachedOrPrepared(source: FinancialBookPhotographSource, key: string): Promise<PagePhotograph | undefined> {
  // Production asset URLs are content-hashed keys; dev URLs and embedded originals are not.
  const persistent = import.meta.env.PROD && !source.dataUri.startsWith("data:");
  const cached = persistent ? await readCachedPhotograph(source.imageId, key) : undefined;
  if (cached) return { imageId: source.imageId, dataUri: cached, cropApplied: Boolean(source.requiredCrop) };
  const fresh = await preparePhotograph(source);
  if (fresh && persistent) void writeCachedPhotograph(source.imageId, key, fresh.dataUri);
  return fresh;
}

async function preparePhotograph(source: FinancialBookPhotographSource): Promise<PagePhotograph | undefined> {
  const image = new Image();
  const canvas = document.createElement("canvas");
  try {
    // The load event fires in a hidden or minimised window too, where decode() may wait.
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("Photograph decode failed.")); image.src = source.dataUri; });
    // A redaction crop always wins; otherwise the page's editorial framing applies.
    const [x, y, width, height] = source.requiredCrop ?? source.compositionCrop ?? [0, 0, 1, 1];
    const left = Math.floor(x * image.naturalWidth), top = Math.floor(y * image.naturalHeight);
    const cropWidth = Math.min(image.naturalWidth - left, Math.floor(width * image.naturalWidth));
    const cropHeight = Math.min(image.naturalHeight - top, Math.floor(height * image.naturalHeight));
    const scale = Math.min(1, 2048 / cropWidth, 2240 / cropHeight);
    canvas.width = Math.max(1, Math.round(cropWidth * scale));
    canvas.height = Math.max(1, Math.round(cropHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context || cropWidth <= 0 || cropHeight <= 0) return undefined;
    context.drawImage(image, left, top, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
    // Neutral black-and-white with normalized contrast: no warm or sepia cast.
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    let low = 255, high = 0;
    for (let at = 0; at < pixels.data.length; at += 4) {
      const gray = .2126 * pixels.data[at] + .7152 * pixels.data[at + 1] + .0722 * pixels.data[at + 2];
      low = Math.min(low, gray); high = Math.max(high, gray);
    }
    const range = Math.max(1, high - low);
    for (let at = 0; at < pixels.data.length; at += 4) {
      const gray = .2126 * pixels.data[at] + .7152 * pixels.data[at + 1] + .0722 * pixels.data[at + 2];
      const tone = Math.max(0, Math.min(255, ((gray - low) / range) ** (source.gamma ?? 1) * 255 * 1.1 - 8));
      pixels.data[at] = tone; pixels.data[at + 1] = tone; pixels.data[at + 2] = tone;
    }
    context.putImageData(pixels, 0, 0);
    return { imageId: source.imageId, dataUri: canvas.toDataURL("image/jpeg", .94), cropApplied: Boolean(source.requiredCrop) };
  } catch {
    // An unavailable photograph must never prevent the composed financial pages
    // and accessible text from working on another clean checkout/device.
    return undefined;
  } finally {
    image.src = "";
    canvas.width = 0; canvas.height = 0;
  }
}
