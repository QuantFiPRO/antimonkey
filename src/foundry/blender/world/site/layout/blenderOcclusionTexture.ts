import type { Texture } from "three";
import type { SiteFootprints } from "./blenderLayout";
import { repairOcclusion } from "./blenderLayoutGround";

type RepairCanvas = HTMLCanvasElement | OffscreenCanvas;
/**
 * Canvases to try, best first: a DOM canvas on the page (every browser draws, reads back and
 * uploads one), then an OffscreenCanvas where there is no document.
 */
function repairCanvases(width: number, height: number): (() => RepairCanvas)[] {
  const makers: (() => RepairCanvas)[] = [];
  if (typeof document !== "undefined") makers.push(() => Object.assign(document.createElement("canvas"), { width, height }));
  if (typeof OffscreenCanvas !== "undefined") makers.push(() => new OffscreenCanvas(width, height));
  return makers;
}

/**
 * Draws the decoded occlusion map into a canvas, repairs it and points the texture at the canvas.
 * The repair is shading only: if a browser cannot draw or read the map back, the exported map
 * stays and the model still loads instead of the whole scene falling back.
 */
export function repairOcclusionTexture(texture: Texture, footprints: SiteFootprints): boolean {
  const image = texture.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!image || !(image.width > 0) || !(footprints.vacated.length + footprints.occupied.length)) return false;
  for (const make of repairCanvases(image.width, image.height)) {
    try {
      const canvas = make();
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context || !("drawImage" in context)) continue;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height);
      pixels.data.set(repairOcclusion(pixels.data, image.width, image.height, footprints));
      context.putImageData(pixels, 0, 0);
      // Release the decoded bitmap only once its replacement is complete.
      (image as { close?: () => void }).close?.();
      texture.image = canvas;
      texture.needsUpdate = true;
      return true;
    } catch { /* Expected fallback: This browser cannot read the map back; try the next canvas, else keep the exported shading. */ }
  }
  return false;
}
