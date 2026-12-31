import { scaledDimensions } from "../calendarDate";
import type { TimelineImageUpload } from "../../../../../desktop/api/pocketbase/pocketbase";

export const IMAGE_ACCEPT = "image/*";
export const IMAGE_TYPE_ERROR = "Drop an image file.";

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"];

function isImage(file: File): boolean {
  const name = file.name.toLowerCase();
  return file.type.startsWith("image/") || IMAGE_EXTENSIONS.some((e) => name.endsWith(e));
}

/** Every image in a paste or drop, in order. Images only — unlike the Content
 *  page, .md and .csv are meaningless in a calendar cell. */
export function imagesFromTransfer(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files = Array.from(data.files).filter(isImage);
  if (files.length) return files;
  return Array.from(data.items).flatMap((item) => {
    if (item.kind !== "file") return [];
    const file = item.getAsFile();
    return file && isImage(file) ? [file] : [];
  });
}

function hasAlpha(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const { data } = ctx.getImageData(0, 0, w, h);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

/** Caps the long edge and re-encodes. JPEG unless the pixels actually carry
 *  transparency — a 4 MB screenshot lands ~150-250 KB, which matters because
 *  plugin-http ships the request body as a JSON number array over the IPC bridge.
 *  1400px is well above what either consumer needs (the on-screen cell is under
 *  300px wide, a 4K export cell is 560px), so nothing is ever upscaled. */
export async function downscaleImage(file: File, max = 1400): Promise<TimelineImageUpload> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = scaledDimensions(bitmap.width, bitmap.height, max);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    throw new Error("Could not process this image.");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const png = hasAlpha(ctx, width, height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, png ? "image/png" : "image/jpeg", 0.85),
  );
  if (!blob) throw new Error("Could not process this image.");
  return { blob, filename: `calendar.${png ? "png" : "jpg"}` };
}
