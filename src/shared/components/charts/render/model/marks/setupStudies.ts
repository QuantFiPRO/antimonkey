import type { ChartOverlay } from "../types";
import { drawLiquidity } from "./liquidityPaint";
import { drawSniperBackground, drawSniperForeground } from "./sniperPaint";
export { LIQUIDITY_UPPER } from "./studyPaint";
interface StudyPaintOptions {
  ctx: CanvasRenderingContext2D;
  overlays: ChartOverlay[];
  pixelX: (overlay: ChartOverlay, i: number) => number;
  toY: (price: number) => number;
  plot: { x: number; y: number; width: number; height: number };
  foreground: boolean;
  opacity: number;
}
function timeX(overlay: ChartOverlay, time: number, pixelX: StudyPaintOptions["pixelX"]) {
  const data = overlay.data;
  let lo = 0, hi = data.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (data[mid].x < time) lo = mid + 1; else hi = mid; }
  if (lo === 0 || data[lo].x === time) return pixelX(overlay, lo);
  const prior = lo - 1, fraction = (time - data[prior].x) / (data[lo].x - data[prior].x || 1);
  return pixelX(overlay, prior) + fraction * (pixelX(overlay, lo) - pixelX(overlay, prior));
}
/** One clipped painter for live charts and PNG export. No additional axis or layout space. */
export function drawSetupStudies({ ctx, overlays, pixelX, toY, plot, foreground, opacity }: StudyPaintOptions) {
  ctx.save(); ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.width, plot.height); ctx.clip();
  ctx.globalAlpha *= opacity;
  for (const overlay of overlays) {
    const study = overlay.study;
    if (!study || !overlay.data.length) continue;
    const x = (time: number) => timeX(overlay, time, pixelX);
    const painter = { ctx, x, toY, plot, from: overlay.data[0].x };
    if (study.kind === "sniper") {
      if (foreground) drawSniperForeground(painter, study); else drawSniperBackground(painter, study);
    } else drawLiquidity(painter, study.zones ?? [], foreground);
  }
  ctx.restore();
}
