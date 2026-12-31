import type { CSSProperties } from "react";

/**
 * Which part of an event's image a day cell shows. The cell crops with
 * `object-fit: cover`; x and y are the object-position percents and zoom scales
 * the picture around that same point, so every value keeps the view inside the
 * image. Stored as "x,y,zoom" text; "" means the centered default.
 */
export interface ImageFocus {
  x: number;
  y: number;
  zoom: number;
}

export const DEFAULT_FOCUS: ImageFocus = { x: 50, y: 50, zoom: 1 };
export const MAX_ZOOM = 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const clampZoom = (zoom: number) => clamp(Number.isFinite(zoom) ? zoom : 1, 1, MAX_ZOOM);

export function parseImageFocus(text: string | null | undefined): ImageFocus {
  const parts = (text ?? "").split(",").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return DEFAULT_FOCUS;
  return { x: clamp(parts[0], 0, 100), y: clamp(parts[1], 0, 100), zoom: clampZoom(parts[2]) };
}

export function formatImageFocus(focus: ImageFocus): string {
  const x = Math.round(clamp(focus.x, 0, 100) * 10) / 10;
  const y = Math.round(clamp(focus.y, 0, 100) * 10) / 10;
  const zoom = Math.round(clampZoom(focus.zoom) * 100) / 100;
  return x === 50 && y === 50 && zoom === 1 ? "" : `${x},${y},${zoom}`;
}

/** Inline style for the cell's `object-fit: cover` image. */
export function imageFocusStyle(focus: ImageFocus): CSSProperties | undefined {
  if (focus.x === 50 && focus.y === 50 && focus.zoom === 1) return undefined;
  const origin = `${focus.x}% ${focus.y}%`;
  return { objectPosition: origin, transformOrigin: origin, transform: focus.zoom > 1 ? `scale(${focus.zoom})` : undefined };
}

export interface CoverBox {
  naturalWidth: number;
  naturalHeight: number;
  width: number;
  height: number;
}

/**
 * Moves the view so the picture follows the pointer by (dx, dy) pixels. With a
 * cover crop at `zoom`, the picture overhangs the frame by zoom × rendered size
 * minus the frame, and the focus percent spans exactly that overhang.
 */
export function panImageFocus(focus: ImageFocus, dx: number, dy: number, box: CoverBox): ImageFocus {
  if (!box.naturalWidth || !box.naturalHeight || !box.width || !box.height) return focus;
  const cover = Math.max(box.width / box.naturalWidth, box.height / box.naturalHeight);
  const overhangX = focus.zoom * box.naturalWidth * cover - box.width;
  const overhangY = focus.zoom * box.naturalHeight * cover - box.height;
  return {
    ...focus,
    x: overhangX > 0.5 ? clamp(focus.x - (dx / overhangX) * 100, 0, 100) : focus.x,
    y: overhangY > 0.5 ? clamp(focus.y - (dy / overhangY) * 100, 0, 100) : focus.y,
  };
}

// Until the calendar collection has an `image_focus` field, the desktop keeps a
// saved event's crop on this machine, keyed by the record id.
const storageKey = (id: string) => `antimonkey.calendar.imageFocus.${id}`;

export function storedImageFocus(id: string): string {
  try {
    return globalThis.localStorage?.getItem(storageKey(id)) ?? "";
  } catch {
    return "";
  }
}

export function storeImageFocus(id: string, text: string): void {
  try {
    if (text) globalThis.localStorage?.setItem(storageKey(id), text);
    else globalThis.localStorage?.removeItem(storageKey(id));
  } catch {
    // Expected fallback: with storage blocked the crop is not remembered on this machine.
  }
}

/**
 * The saved crop text of one of an event's images. Crops are kept on this
 * machine per file name; the first image also reads the older per-event copy.
 */
export function imageFocusTextFor(event: { id: string }, name: string, index: number): string {
  return storedImageFocus(`${event.id}/${name}`) || (index === 0 ? storedImageFocus(event.id) : "");
}
