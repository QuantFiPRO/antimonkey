import { DEFAULT_CHART_FILL_INTENSITY,drawPriceArea,drawVerticalChartGrid } from "../../../../../utils/chart/display/render/appearance/chartAppearance";
import type { MarketPoint } from "../../../../../utils/chart/display/render/transition/chartTransition";
import { intradayAxisCandidates,layoutAxisLabels } from "../../../../../utils/chart/axis/time/chartXAxis";
import { observationRuns } from "../../../../../utils/market/sessions/tradingSessions";
import { paintSessionColors,sessionEndpointColor,type AfterHoursRegion } from "../../../../../utils/chart/axis/time/chartSessionColor";

/** Subdued logo centered behind the chart's bars and price line. */
export function drawLogoWatermark(ctx: CanvasRenderingContext2D, logo: HTMLCanvasElement | null, left: number, top: number, width: number, height: number) {
  if (!logo) return;
  const aspect = logo.width / logo.height;
  const w = Math.min(width * 0.375, height * 0.225 * aspect, 425), h = w / aspect;
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(logo, left + (width - w) / 2, top + (height - h) / 2, w, h);
  ctx.restore();
}

export function drawWatermark(
  ctx: CanvasRenderingContext2D,
  text: string,
  padLeft: number,
  padTop: number,
  cw: number,
  ch: number,
  maxSize: number,
  color?: string,
) {
  ctx.save();
  let size = Math.min(ch * 0.2, maxSize);
  const setFont = () => { ctx.font = `${size}px 'Black Ops One', 'Segoe UI', system-ui, sans-serif`; };
  setFont();
  const maxW = cw * 0.5;
  const tw = ctx.measureText(text).width;
  if (tw > maxW) {
    size *= maxW / tw;
    setFont();
  }
  const cx = padLeft + cw / 2;
  const cy = padTop + ch / 2;
  const grad = ctx.createLinearGradient(0, cy - size / 2, 0, cy + size / 2);
  if (color) {
    grad.addColorStop(0, color);
    grad.addColorStop(1, "transparent");
    ctx.globalAlpha = 0.24;
  } else {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.14)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0.025)");
  }
  ctx.fillStyle = grad;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy);
  ctx.restore();
}

/** Identical session ticks for a loaded chart and its empty loading frame. */
export function drawIntradayTimeAxis(
  ctx: CanvasRenderingContext2D,
  marketOpen: number,
  marketClose: number,
  toX: (timestamp: number) => number,
  top: number,
  width: number,
  height: number,
  showGridLines: boolean,
) {
  ctx.font = "11px 'Segoe UI', system-ui, sans-serif";
  const left = toX(marketOpen), right = left + width;
  const labels = layoutAxisLabels(intradayAxisCandidates(marketOpen, marketClose, toX, width), left, right, text => ctx.measureText(text).width);
  for (const tick of labels) {
    if (showGridLines) drawVerticalChartGrid(ctx, tick.x, { x: left, y: top, width, height });
    ctx.fillStyle = "#888"; ctx.textAlign = "left";
    ctx.fillText(tick.label, tick.left, top + height + 28);
  }
}

export function drawMarketLine(
  ctx: CanvasRenderingContext2D,
  points: readonly MarketPoint[],
  toX: (marketX: number) => number,
  toY: (value: number) => number,
  color: string,
  alpha: number,
  plotLeft: number,
  plotTop: number,
  plotWidth: number,
  plotHeight: number,
  fill = true,
  fillIntensity = DEFAULT_CHART_FILL_INTENSITY,
  runs?: ReturnType<typeof observationRuns>,
  sessionColors?: { region: AfterHoursRegion | null; timeToX: (time: number) => number },
) {
  if (points.length < 2 || alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.rect(plotLeft, plotTop, plotWidth, plotHeight);
  ctx.clip();

  const pathRuns = runs ?? [{ from: 0, to: points.length - 1, fill: true }];
  const paintPrice = (paintColor: string) => {
    // Each color clip uses the established fill at its original opacity.
    if (fill) drawPriceArea(ctx, points.length, i => toX(points[i].marketX), i => toY(points[i].y), paintColor,
      { x: plotLeft, y: plotTop, width: plotWidth, height: plotHeight }, fillIntensity, pathRuns.filter(run => run.fill));
    for (const run of pathRuns) {
      ctx.beginPath(); ctx.moveTo(toX(points[run.from].marketX), toY(points[run.from].y));
      for (let i = run.from + 1; i <= run.to; i++) ctx.lineTo(toX(points[i].marketX), toY(points[i].y));
      ctx.strokeStyle = paintColor; ctx.lineWidth = points.length > 100 ? 1.5 : 2;
      ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.setLineDash([]); ctx.stroke();
    }
  };
  if (sessionColors) paintSessionColors(ctx, color, sessionColors.region, sessionColors.timeToX,
    { x: plotLeft, y: plotTop, width: plotWidth, height: plotHeight }, paintPrice);
  else paintPrice(color);

  ctx.restore();
  ctx.save();
  ctx.globalAlpha = alpha;
  const last = points[points.length - 1];
  const endpointColor = sessionEndpointColor(last.x, color, sessionColors?.region ?? null);
  const lastX = toX(last.marketX);
  const lastY = toY(last.y);
  if (lastX < plotLeft || lastX > plotLeft + plotWidth) { ctx.restore(); return; }
  ctx.beginPath();
  ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
  ctx.fillStyle = endpointColor;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(lastX, lastY, 6, 0, Math.PI * 2);
  ctx.fillStyle = endpointColor + "44";
  ctx.fill();
  ctx.restore();
}
