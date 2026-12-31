export const MAX_CLIPBOARD_IMAGE_PIXELS = 32 * 1024 * 1024;
export const MAX_CLIPBOARD_IMAGE_BYTES = 64 * 1024 * 1024;

/** PNG is the common image format supported by the browser clipboard API.
 * Keep PNG bytes intact; decode other formats at their full natural size. */
export async function clipboardPng(blob: Blob): Promise<Blob> {
  if (!blob.size || blob.size > MAX_CLIPBOARD_IMAGE_BYTES) throw new Error("This image is empty or too large to copy.");
  if (blob.type === "image/png") return blob;
  let bitmap: ImageBitmap | HTMLImageElement;
  let release: () => void;
  if (typeof createImageBitmap === "function" && blob.type !== "image/svg+xml") {
    bitmap = await createImageBitmap(blob);
    release = () => (bitmap as ImageBitmap).close();
  } else {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    try {
      image.src = url;
      await image.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("Could not decode this image.");
    }
    bitmap = image;
    release = () => URL.revokeObjectURL(url);
  }
  let canvas: HTMLCanvasElement | undefined;
  try {
    const width = "naturalWidth" in bitmap ? bitmap.naturalWidth : bitmap.width;
    const height = "naturalHeight" in bitmap ? bitmap.naturalHeight : bitmap.height;
    if (width <= 0 || height <= 0 || width * height > MAX_CLIPBOARD_IMAGE_PIXELS) throw new Error("This image is too large to copy at its original dimensions.");
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image conversion is unavailable.");
    context.drawImage(bitmap, 0, 0, width, height);
    const png = await new Promise<Blob | null>((resolve) => canvas!.toBlob(resolve, "image/png"));
    if (!png) throw new Error("Could not convert this image to PNG.");
    if (png.size > MAX_CLIPBOARD_IMAGE_BYTES) throw new Error("This image is too large to copy.");
    return png;
  } finally {
    release();
    // Release backing pixels without waiting for a future garbage collection.
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}

export function imageClipboardError(error: unknown): string {
  if (error && typeof error === "object" && "name" in error && error.name === "NotAllowedError") {
    return "Clipboard access was denied. Allow clipboard access and try again.";
  }
  return error instanceof Error ? error.message : "Could not copy the image. Try again.";
}

/** Construct the ClipboardItem during the click, before fetching/decoding, so
 * browsers can retain transient user activation through the promised PNG. */
export async function writeImageClipboard(loadPng: () => Promise<Blob>, nativeWrite?: (png: Blob) => Promise<void>): Promise<void> {
  const browserWrite = typeof navigator !== "undefined" && navigator.clipboard?.write;
  const browserSupported = Boolean(browserWrite && typeof ClipboardItem !== "undefined");
  if (!browserSupported && !nativeWrite) throw new Error("Image copying is not supported in this browser.");
  const pending = loadPng();
  // A denied browser write may reject before its promised image is ready.
  // Native fallback reuses the same image; otherwise consume any later failure.
  void pending.catch(() => undefined);
  if (browserSupported) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pending })]);
      return;
    } catch (error) {
      if (!nativeWrite) throw new Error(imageClipboardError(error));
    }
  }
  await nativeWrite!(await pending);
}
