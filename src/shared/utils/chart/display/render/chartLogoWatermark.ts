/** Keep the white artwork; remove the black field, compression noise and red rule. */
export function maskChartLogoPixels(data: Uint8ClampedArray): void {
  for (let index = 0; index < data.length; index += 4) {
    const white = Math.min(data[index], data[index + 1], data[index + 2]);
    const red = data[index] - Math.max(data[index + 1], data[index + 2]);
    const coverage = red > 32 ? 0 : Math.max(0, (white - 24) / 231);
    data[index + 3] = Math.round(data[index + 3] * coverage);
    data[index] = data[index + 1] = data[index + 2] = 255;
  }
}

/** Prepare once on image load so live charts and exports draw the same transparent mark. */
export function prepareChartLogoWatermark(logo: HTMLImageElement): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(logo.naturalWidth * 0.82);
  canvas.height = Math.round(logo.naturalHeight * 0.325);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(logo, logo.naturalWidth * 0.09, logo.naturalHeight * 0.32,
    logo.naturalWidth * 0.82, logo.naturalHeight * 0.325, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  maskChartLogoPixels(pixels.data);
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}
