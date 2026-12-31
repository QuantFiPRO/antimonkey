import { drawQuoteBadge } from "../../../support/theme/market/quoteBadge";
import { MARKET_DOWN,MARKET_UP } from "../../../support/theme/market/marketColors";
import { type ChartImageOptions,type ChartExportEdition,chartImagePolicy,DEFAULT_CHART_IMAGE_TITLE } from "./chartImagePreferences";

export interface ChartImageQuote {
  ticker: string;
  /** Already formatted, e.g. "$3.99". */
  price: string | null;
  changePercent: number | null;
  rangeLabel?: string;
}

/** The chart's own frame in CSS pixels, painted by LineChart under a scale transform. */
export interface ChartImageSource {
  cssWidth: number;
  cssHeight: number;
  paint: (ctx: CanvasRenderingContext2D, options: ChartImageOptions) => void;
  /** Overlays (annotations) in device pixels, origin at the chart's top left; `scale` is device px per CSS px. */
  paintOverlay?: (ctx: CanvasRenderingContext2D, scale: number) => void;
}

/** Height of the quote row above the chart, in CSS pixels. */
const HEADER_HEIGHT = 46;

/** Every export is the same 16:9 picture, whatever screen it was saved from: 3840 × 2160 (4K UHD). */
export const CHART_IMAGE_SIZE = { width: 3840, height: 2160 } as const;
/**
 * The frame the export is laid out in, in CSS pixels: 960 wide, so the quote row
 * and axes keep their desktop proportions, and the chart below the quote row.
 * A phone's narrow pane is never copied, which is what crowded the header.
 */
export const CHART_IMAGE_FRAME = { cssWidth: 960, cssHeight: (960 * CHART_IMAGE_SIZE.height) / CHART_IMAGE_SIZE.width - HEADER_HEIGHT } as const;

function relativeLuminance(color: string): number | null {
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return null;
  probe.fillStyle = "#000";
  probe.fillStyle = color;
  const normalized = probe.fillStyle;
  const hex = /^#([0-9a-f]{6})$/i.exec(normalized);
  const rgba = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(normalized);
  const channels = hex
    ? [0, 2, 4].map((offset) => parseInt(hex[1].slice(offset, offset + 2), 16))
    : rgba
      ? [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])]
      : null;
  if (!channels) return null;
  const [r, g, b] = channels.map((value) => {
    const unit = value / 255;
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The reference quote badge (`.quote-change-pill`): a black bevel with a dark
 * coloured edge and the figure in the up/down colour.
 */
function drawChangePill(ctx: CanvasRenderingContext2D, text: string, x: number, centerY: number, positive: boolean): number {
  return drawQuoteBadge(ctx, text, x, centerY, positive ? "up" : "down");
}

/**
 * Compose the export: the background, a quote row (logo, ticker, price, the
 * change badge, the date) with the title on the right, then the chart exactly
 * as the dashboard paints it, scaled to `width` device pixels.
 */
export function renderChartImage(
  source: ChartImageSource,
  quote: ChartImageQuote,
  options: ChartImageOptions,
  width: number,
  logo: HTMLCanvasElement | null,
  brand: CanvasImageSource | null = null,
  edition: ChartExportEdition = "desktop",
): HTMLCanvasElement | null {
  options = chartImagePolicy(options, edition);
  if (!(source.cssWidth > 0) || !(source.cssHeight > 0)) return null;
  const scale = width / source.cssWidth;
  const cssHeight = HEADER_HEIGHT + source.cssHeight;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(cssHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = options.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const light = (relativeLuminance(options.background) ?? 0) > 0.45;
  const primary = light ? "#111111" : "#e8e8e8";
  const secondary = light ? "#3a3a3a" : "#C7C7C7";
  const muted = light ? "#5a5a5a" : "#8a8a8a";

  // ── Quote row, in CSS pixels ──
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const centerY = HEADER_HEIGHT / 2 + 4;
  let cursor = 16;
  if (options.logo && logo) {
    const logoHeight = 18;
    const logoWidth = (logo.width / logo.height) * logoHeight;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(logo, cursor, centerY - logoHeight / 2 - 1, logoWidth, logoHeight);
    cursor += logoWidth + 10;
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if (options.ticker) {
    ctx.fillStyle = primary;
    ctx.font = "700 17px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(quote.ticker, cursor, centerY);
    cursor += ctx.measureText(quote.ticker).width + 10;
  }

  const positive = (quote.changePercent ?? 0) >= 0;
  if (options.spot && quote.price) {
    ctx.fillStyle = positive ? MARKET_UP : MARKET_DOWN;
    ctx.font = "600 20px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(quote.price, cursor, centerY);
    cursor += ctx.measureText(quote.price).width + 8;
  }
  if (options.change && quote.changePercent != null && Number.isFinite(quote.changePercent)) {
    const text = `${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%`;
    cursor += drawChangePill(ctx, text, cursor, centerY, positive) + 12;
  }
  if (options.date) {
    const date = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    ctx.fillStyle = muted;
    ctx.font = "12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left";
    const dateText = quote.rangeLabel ? `${date} · ${quote.rangeLabel}` : date;
    const dateWidth = ctx.measureText(dateText).width;
    ctx.font = options.title.trim() === DEFAULT_CHART_IMAGE_TITLE ? "400 16px 'Black Ops One'" : "600 14px 'Segoe UI', system-ui, sans-serif";
    const brandLeft = source.cssWidth - 32 - ctx.measureText(options.title.trim()).width - (options.title.trim() === DEFAULT_CHART_IMAGE_TITLE ? 34 : 0);
    ctx.font = "12px 'Segoe UI', system-ui, sans-serif";
    if (cursor + dateWidth <= brandLeft) ctx.fillText(dateText, cursor, centerY);
  }
  const title = options.title.trim();
  if (title) {
    const brandTitle = title === DEFAULT_CHART_IMAGE_TITLE;
    ctx.font = brandTitle ? "400 16px 'Black Ops One'" : "600 14px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left";
    const titleWidth = ctx.measureText(title).width;
    const x = source.cssWidth - 16 - titleWidth;
    if (brandTitle && brand) { ctx.imageSmoothingQuality = "high"; ctx.drawImage(brand, x - 34, centerY - 14, 28, 28); }
    ctx.fillStyle = brandTitle ? primary : secondary;
    if (brandTitle) {
      ctx.fillText("ANTI", x, centerY);
      ctx.fillStyle = "#C80000";
      ctx.fillText("MONKEY", x + ctx.measureText("ANTI").width, centerY);
    } else ctx.fillText(title, x, centerY);
  }
  ctx.strokeStyle = light ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1; ctx.setLineDash([]); ctx.beginPath();
  ctx.moveTo(16, HEADER_HEIGHT - 0.5); ctx.lineTo(source.cssWidth - 16, HEADER_HEIGHT - 0.5); ctx.stroke();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // ── The chart, painted by the dashboard's own renderer ──
  ctx.setTransform(scale, 0, 0, scale, 0, HEADER_HEIGHT * scale);
  ctx.save();
  source.paint(ctx, options);
  ctx.restore();

  if (source.paintOverlay) {
    ctx.setTransform(1, 0, 0, 1, 0, HEADER_HEIGHT * scale);
    ctx.save();
    source.paintOverlay(ctx, scale);
    ctx.restore();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

export { type ChartImageOptions, DEFAULT_CHART_IMAGE_BACKGROUND, DEFAULT_CHART_IMAGE_TITLE, type ChartExportEdition, chartImagePolicy, loadChartImagePrefs, saveChartImagePrefs, loadAntimonkeyBrand, loadChartImageLogo } from "./chartImagePreferences";
