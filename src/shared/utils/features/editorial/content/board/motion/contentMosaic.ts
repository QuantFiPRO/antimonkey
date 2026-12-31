/** A card preview shows at most four tiles: one full bleed, two side by side, a tall
 *  half plus two stacked quadrants, or a 2x2. Anything past that is counted, not drawn. */
export const MOSAIC_MAX = 4;

export function mosaicTiles(images: string[]): { tiles: string[]; overflow: number } {
  return {
    tiles: images.slice(0, MOSAIC_MAX),
    overflow: Math.max(0, images.length - MOSAIC_MAX),
  };
}
