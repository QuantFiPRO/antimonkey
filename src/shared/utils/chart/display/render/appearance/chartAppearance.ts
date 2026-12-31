export type ChartYAxisSide = "left" | "right";
export const DEFAULT_CHART_FILL_INTENSITY = 70;
/** CSS ripple: 6px body + 2px inset, scaled 3.4×; include its border and canvas pulse. */
export const PRICE_MARKER_SAFE_INSET = 18;
/** Keep the established price/Volume vertical geometry when tuning the right edge. */
export const PRICE_MARKER_VERTICAL_INSET = 20;

/** Divider shares the canvas edges, including the bottom time-axis region. */
export function drawPriceAxisDivider(ctx: CanvasRenderingContext2D, x: number, height: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 1; ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  ctx.restore();
}

/** Shared plot geometry for the live canvas, loading frame, hover and export. */
/**
 * The price axis never shares an edge with an overlay's own scale (SHORT %):
 * overlay axes always take the right edge, so the price labels move left.
 */
export function effectivePriceAxisSide(requested: ChartYAxisSide, overlayAxisCount: number): ChartYAxisSide {
  return overlayAxisCount > 0 ? "left" : requested;
}

export function chartPlotPadding({
  hideLabel = false, showDateAxis = false, noYAxis = false, yAxisSide = "left",
  edgeToEdge = false, overlayAxisCount = 0, hasLaneAxis = false,
}: {
  hideLabel?: boolean;
  showDateAxis?: boolean;
  noYAxis?: boolean;
  yAxisSide?: ChartYAxisSide;
  edgeToEdge?: boolean;
  overlayAxisCount?: number;
  hasLaneAxis?: boolean;
}) {
  const priceAxisWidth = !noYAxis && yAxisSide === "right" ? 48 : 0;
  return {
    top: hideLabel ? (edgeToEdge ? 0 : 12) : 30,
    right: Math.max(PRICE_MARKER_SAFE_INSET, priceAxisWidth + overlayAxisCount * 56, hasLaneAxis ? 50 : 0),
    bottom: showDateAxis ? 36 : 30,
    left: !noYAxis && yAxisSide === "left" ? 48 : (edgeToEdge ? 0 : 4),
  };
}

/** Keep the opening gridline, but never draw a vertical rule on the far right. */
export function drawVerticalChartGrid(
  ctx: CanvasRenderingContext2D, x: number,
  plot: { x: number; y: number; width: number; height: number },
) {
  if (x < plot.x || x >= plot.x + plot.width - 0.5) return;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.055)";
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x, plot.y);
  ctx.lineTo(x, plot.y + plot.height);
  ctx.stroke();
}

/** 0→1 with zero slope and curvature at both ends (Perlin's smootherstep). */
export const smootherstep = (t: number) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const SHADE_FEATHER_STOPS = 12;
/**
 * Gradient stops for the black "sunglasses" over a completed session. A
 * feathered edge eases in with smootherstep rather than a straight ramp, whose
 * slope breaks at both ends read as faint light/dark lines (Mach bands) at the
 * open. `feather` is the fraction of the shade's width given to each eased edge.
 */
export function sessionShadeStops(
  alpha: number, feather: number, featherFrom: boolean, featherTo: boolean,
): Array<[number, string]> {
  const shade = (k: number) => k >= 1 ? `rgba(0,0,0,${alpha})` : k <= 0 ? "rgba(0,0,0,0)" : `rgba(0,0,0,${+(alpha * k).toFixed(4)})`;
  const edge = Math.max(0, Math.min(0.5, feather));
  const stops: Array<[number, string]> = [];
  if (featherFrom && edge > 0) {
    for (let i = 0; i <= SHADE_FEATHER_STOPS; i++) stops.push([edge * i / SHADE_FEATHER_STOPS, shade(smootherstep(i / SHADE_FEATHER_STOPS))]);
  } else stops.push([0, shade(1)]);
  if (featherTo && edge > 0) {
    for (let i = SHADE_FEATHER_STOPS; i >= 0; i--) stops.push([1 - edge * i / SHADE_FEATHER_STOPS, shade(smootherstep(i / SHADE_FEATHER_STOPS))]);
  } else stops.push([1, shade(1)]);
  return stops;
}

/** One smooth local colour field, translated beneath each price sample. */
export function createPriceFillGradient(
  ctx: CanvasRenderingContext2D, color: string, top: number, bottom: number,
  intensity: number,
) {
  const rgb = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  const strength = Math.max(0, Math.min(100, intensity)) / 100;
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  // Sample one cubic fade densely enough to avoid visible slope changes at a
  // handful of hand-authored stops. Keep the approved peak alpha/intensity.
  for (let index = 0; index <= 32; index++) {
    const position = index / 32;
    const alpha = 0.36 * (1 - position) ** 3 * strength;
    const tint = rgb.map(channel => Math.round(channel + (255 - channel) * 0.1 * (1 - position)));
    gradient.addColorStop(position, `rgba(${tint.join(", ")}, ${alpha})`);
  }
  return gradient;
}

type FillSurface = HTMLCanvasElement | OffscreenCanvas;
/** Effect-owned, bounded cache: keep the live and export resolutions together. */
export type PriceAreaCache = Map<string, FillSurface>;
export const createPriceAreaCache = (): PriceAreaCache => new Map();

/**
 * 8x8 ordered-dither thresholds in (0, 1). The fill's alpha peaks near 64/255,
 * so its long dark tail spans only a few 8-bit levels: rounded, each level
 * became a flat plateau with a visible edge (worst in the near-black tail).
 * Adding a threshold before truncating keeps every block's mean on the exact
 * curve, turning those plateaus into an invisible one-level texture.
 */
const DITHER_8X8 = (() => {
  let matrix = [[0]];
  for (let size = 1; size < 8; size *= 2) {
    const next: number[][] = Array.from({ length: size * 2 }, () => []);
    for (let y = 0; y < size * 2; y++) for (let x = 0; x < size * 2; x++) {
      next[y][x] = 4 * matrix[y % size][x % size] + [[0, 2], [3, 1]][y >= size ? 1 : 0][x >= size ? 1 : 0];
    }
    matrix = next;
  }
  return Float32Array.from(matrix.flat(), value => (value + 0.5) / 64);
})();
/** ImageData is RGBA bytes; pack whole pixels without assuming the host's byte order. */
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const ALPHA_SHIFT = LITTLE_ENDIAN ? 24 : 0;
const packRgb = (r: number, g: number, b: number) => (LITTLE_ENDIAN ? r | g << 8 | b << 16 : r << 24 | g << 16 | b << 8) >>> 0;

function fillSurface(width: number, height: number): FillSurface {
  const surface = typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(width, height) : document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  return surface;
}

/**
 * Translate a one-column fade lookup along the actual piecewise-linear price
 * curve, at device-pixel centres. Each column is written once, so joins have
 * neither overdraw seams nor separate session tones. Clip against the exact
 * price path to retain subpixel edges and leave discrete observations unfilled.
 * The fade distance is 70% of the price pane at every x, including exports.
 * Alpha is ordered-dithered per device pixel, so the fade has no 8-bit bands.
 * Rebuild only for changed geometry/resolution; settled hover is one drawImage.
 * A caller's geometryKey must change whenever its data or transforms change.
 */
export function drawPriceArea(
  ctx: CanvasRenderingContext2D, count: number,
  toX: (index: number) => number, toY: (index: number) => number,
  color: string, plot: { x: number; y: number; width: number; height: number },
  intensity = DEFAULT_CHART_FILL_INTENSITY,
  runs: ReadonlyArray<{ from: number; to: number }> = [{ from: 0, to: count - 1 }],
  cache?: PriceAreaCache,
  geometryKey = "",
) {
  if (count < 2 || intensity <= 0 || plot.width <= 0 || plot.height <= 0) return;
  const transform = ctx.getTransform();
  const scaleX = Math.hypot(transform.a, transform.b) || 1;
  const scaleY = Math.hypot(transform.c, transform.d) || 1;
  const width = Math.ceil(plot.width * scaleX), height = Math.ceil(plot.height * scaleY);
  const key = `${geometryKey}:${plot.x}:${plot.y}:${plot.width}:${plot.height}:${scaleX}:${scaleY}:${color}:${Math.min(100, intensity)}`;
  let surface = cache?.get(key);
  if (!surface) {
    const filled = runs.filter(run => run.to > run.from);
    if (!filled.length) return;
    surface = fillSurface(width, height);
    const mask = surface.getContext("2d");
    if (!mask || !("createImageData" in mask)) return;
    const xs = new Map<number, number>(), ys = new Map<number, number>();
    for (const run of filled) for (let i = run.from; i <= run.to; i++) {
      if (xs.has(i)) continue;
      xs.set(i, (toX(i) - plot.x) * scaleX);
      ys.set(i, (toY(i) - plot.y) * scaleY);
    }
    const depth = plot.height * scaleY * 0.7;
    // Quarter-pixel lookup avoids repeated pow/color work in the raster loop.
    // Native drawImage per column under a complex clip is costly on cold 4K
    // frames. Write the field once, then composite the exact path just once.
    const steps = Math.ceil(depth * 4) + 1;
    const tints = new Uint32Array(steps), alphas = new Float32Array(steps);
    const rgb = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
    const strength = Math.min(100, intensity) / 100;
    for (let i = 0; i < steps; i++) {
      const fade = Math.max(0, 1 - i / (depth * 4));
      const [r, g, b] = rgb.map(channel => Math.round(channel + (255 - channel) * 0.1 * fade));
      tints[i] = packRgb(r, g, b);
      // Unchanged approved curve; the dither below decides each pixel's 8-bit level.
      alphas[i] = 255 * 0.36 * fade ** 3 * strength;
    }
    const field = mask.createImageData(width, height);
    const pixels = new Uint32Array(field.data.buffer);
    for (const run of filled) for (let i = run.from; i < run.to; i++) {
      const left = xs.get(i)!, right = xs.get(i + 1)!;
      if (right <= left) continue;
      const top = ys.get(i)!, delta = ys.get(i + 1)! - top;
      // Adjacent segments own disjoint integer columns, even at fractional x.
      const start = Math.max(0, Math.ceil(left - 0.5));
      const end = Math.min(width, Math.ceil(right - 0.5));
      for (let x = start; x < end; x++) {
        const y = top + delta * (x + 0.5 - left) / (right - left);
        const first = Math.max(0, Math.floor(y)), last = Math.min(height, Math.ceil(y + depth));
        for (let row = first; row < last; row++) {
          const at = Math.min(steps - 1, Math.max(0, Math.round((row + 0.5 - y) * 4)));
          const level = (alphas[at] + DITHER_8X8[(row & 7) << 3 | (x & 7)]) | 0;
          pixels[row * width + x] = tints[at] | level << ALPHA_SHIFT;
        }
      }
    }
    mask.putImageData(field, 0, 0);
    mask.globalCompositeOperation = "destination-in";
    mask.fillStyle = "#000";
    mask.fillRect(0, 0, plot.width * scaleX, plot.height * scaleY);
    mask.beginPath();
    for (const run of filled) {
      mask.moveTo(xs.get(run.from)!, ys.get(run.from)!);
      for (let i = run.from + 1; i <= run.to; i++) mask.lineTo(xs.get(i)!, ys.get(i)!);
      mask.lineTo(xs.get(run.to)!, plot.height * scaleY);
      mask.lineTo(xs.get(run.from)!, plot.height * scaleY);
      mask.closePath();
    }
    mask.fill();
    if (cache) {
      if (cache.size >= 2) cache.delete(cache.keys().next().value!);
      cache.set(key, surface);
    }
  }
  // Use the allocated pixel extent, avoiding resampling fractional pane sizes.
  ctx.drawImage(surface, plot.x, plot.y, width / scaleX, height / scaleY);
}
