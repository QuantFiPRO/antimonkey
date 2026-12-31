import { useEffect, useRef, useState, useCallback } from "react";
import { canRenderPriceSeries } from "../../../utils/chart/axis/price/chartPriceStyle";
import { chartPlotPadding, DEFAULT_CHART_FILL_INTENSITY, drawPriceAxisDivider, drawVerticalChartGrid } from "../../../utils/chart/display/render/appearance/chartAppearance";
import { prepareChartLogoWatermark } from "../../../utils/chart/display/render/chartLogoWatermark";
import { offerChartImageExport } from "../../../utils/ui/export/image/imageExport";
import {
  loadChartImageLogo,
  loadAntimonkeyBrand,
  loadChartImagePrefs,
  renderChartImage,
  CHART_IMAGE_FRAME,
  CHART_IMAGE_SIZE,
  type ChartImageOptions,
  type ChartImageQuote,
} from "../../../utils/chart/export/chartImageExport";
import { coordinateFrame } from "../../../support/editing/annotations/geometry/coordinates";
import type { HoverInfo, SettledMarketFrame, ActiveMarketTransition, ExportPainter, ExportFrame, LineChartProps } from "../render/model/types";
import { getTradingDayBounds, drawIntradayTimeAxis, drawLogoWatermark, drawWatermark } from "../render/model/marks/marks";
import { mountLineChartCanvas } from "../render/frame/paint/canvas";

export type { ChartOverlay } from "../render/model/types";

export function LineChart({
  data,
  color,
  label,
  formatValue,
  formatAxisValue,
  style = "line",
  priceStyle = "gradient",
  canvasRef,
  hideValue,
  hideLabel,
  showDateAxis,
  xScaleMode = "index",
  transitionKey,
  interactive,
  overlay,
  overlays,
  showGridLines = true,
  priceGuides,
  exportRef,
  rangeLabel,
  watermarkLabel,
  watermarkColor,
  watermarkImage,
  live = false,
  yDomain,
  yAxisTickUnit,
  yAxisStepCount,
  yAxisSide = "left",
  edgeToEdge = false,
  fillIntensity = DEFAULT_CHART_FILL_INTENSITY,
  noYAxis,
  logScale,
  markers,
  onPlotInsets,
  annotationBridge,
  onExportOverlay,
  exportQuote,
  loading = false,
  cadence,
  sessionNow,
  regularClose,
  observationIntervalMs = 60_000,
  exportEdition = "desktop",
}: LineChartProps) {
  const hoverRef = useRef<HoverInfo | null>(null);
  const liveMarkerRef = useRef<HTMLSpanElement>(null);
  const cadenceActionRef = useRef<HTMLButtonElement>(null);
  const [watermarkAsset, setWatermarkAsset] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    setWatermarkAsset(null);
    if (!watermarkImage) return;
    const logo = new Image();
    logo.onload = () => setWatermarkAsset(prepareChartLogoWatermark(logo));
    logo.src = watermarkImage;
    return () => { logo.onload = null; };
  }, [watermarkImage]);
  const onPlotInsetsRef = useRef(onPlotInsets);
  onPlotInsetsRef.current = onPlotInsets;
  const exportOverlayRef = useRef(onExportOverlay);
  exportOverlayRef.current = onExportOverlay;
  const lastInsetsRef = useRef<{ left: number; right: number } | null>(null);
  const settledMarketFrameRef = useRef<SettledMarketFrame | null>(null);
  const activeMarketTransitionRef = useRef<ActiveMarketTransition | null>(null);
  const lastPulsePointRef = useRef<string>("");
  const formatYAxisValue: (v: number, step?: number) => string = formatAxisValue ?? formatValue;
  const exportPainterRef = useRef<ExportPainter | null>(null);

  useEffect(() => {
    if (!loading || canRenderPriceSeries(data, priceStyle) || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const draw = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const { width: w, height: h } = canvas.getBoundingClientRect();
      if (w <= 0 || h <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.scale(dpr, dpr);
      const pad = chartPlotPadding({ hideLabel, showDateAxis, noYAxis, yAxisSide, edgeToEdge });
      const cw = w - pad.left - pad.right;
      const ch = h - pad.top - pad.bottom;
      if (cw <= 0 || ch <= 0) return;
      if (!noYAxis) {
        for (let index = 0; index <= 4; index++) {
          const y = pad.top + index * ch / 4;
          ctx.fillStyle = "#252525";
          ctx.fillRect(yAxisSide === "right" ? w - pad.right + 8 : pad.left - 34, Math.max(2, y - 2), 26, 5);
          if (showGridLines) {
            ctx.strokeStyle = "rgba(255, 255, 255, 0.055)";
            ctx.beginPath();
            ctx.moveTo(pad.left, y);
            ctx.lineTo(w - pad.right, y);
            ctx.stroke();
          }
        }
      }
      if (showDateAxis && rangeLabel === "1D") {
        const bounds = getTradingDayBounds(Date.now());
        drawIntradayTimeAxis(ctx, bounds.open, bounds.close,
          (time) => pad.left + (time - bounds.open) / (bounds.close - bounds.open) * cw,
          pad.top, cw, ch, showGridLines);
      } else if (showDateAxis) {
        const steps = Math.min(Math.max(3, Math.floor(cw / 80)), 8);
        for (let index = 0; index <= steps; index++) {
          const x = pad.left + index * cw / steps;
          if (showGridLines) drawVerticalChartGrid(ctx, x, { x: pad.left, y: pad.top, width: cw, height: ch });
          ctx.fillStyle = "#252525";
          const left = index === 0 ? x : index === steps ? x - 38 : x - 19;
          ctx.fillRect(left, pad.top + ch + 21, 38, 5);
        }
      }
      if (!noYAxis) drawPriceAxisDivider(ctx, yAxisSide === "right" ? w - pad.right : pad.left, h);
      const text = watermarkLabel ?? (rangeLabel ? `${label} ${rangeLabel}${logScale ? " LOG" : ""}` : "");
      if (text) {
        if (watermarkImage) drawLogoWatermark(ctx, watermarkAsset, pad.left, pad.top, cw, ch);
        else drawWatermark(ctx, text, pad.left, pad.top, cw, ch, 42, watermarkColor);
      }
    };
    draw();
    // Font arrival and resize repaint the same canvas rather than swapping a DOM approximation.
    let disposed = false;
    document.fonts?.load("16px 'Black Ops One'").then(() => { if (!disposed) draw(); }).catch(() => {});
    const observer = new ResizeObserver(draw);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    return () => { disposed = true; observer.disconnect(); };
  }, [loading, data, priceStyle, canvasRef, hideLabel, showDateAxis, noYAxis, yAxisSide, edgeToEdge, showGridLines, rangeLabel, label, logScale, watermarkLabel, watermarkColor, watermarkImage, watermarkAsset]);

  // ── 4K export: the dashboard's own painter at export scale under a quote row ──
  const doExport = useCallback(() => {
    if (!exportPainterRef.current || !canRenderPriceSeries(data, priceStyle)) return;
    const first = data[0].y;
    const last = data[data.length - 1].y;
    const quote: ChartImageQuote = {
      ticker: label,
      price: formatValue(exportQuote?.price ?? last),
      changePercent: exportQuote ? exportQuote.changePercent : first > 0 ? ((last - first) / first) * 100 : null,
      rangeLabel: rangeLabel ? `${rangeLabel}${logScale ? " LOG" : ""}` : undefined,
    };
    const defaults: ChartImageOptions = {
      ...loadChartImagePrefs(exportEdition),
      watermark: watermarkLabel !== "",
      grid: showGridLines,
    };
    void Promise.all([loadChartImageLogo(), loadAntimonkeyBrand()]).then(([logo, brand]) => {
      offerChartImageExport({
        edition: exportEdition,
        filename: `${label}${rangeLabel ? `_${rangeLabel}` : ""}_chart_4K.png`,
        width: CHART_IMAGE_SIZE.width,
        defaults,
        render: (options, width) => {
          const painter = exportPainterRef.current;
          if (!painter) return null;
          const { cssWidth, cssHeight } = CHART_IMAGE_FRAME;
          let frame: ExportFrame | null = null;
          return renderChartImage({
            cssWidth,
            cssHeight,
            paint: (ctx, view) => {
              frame = painter.paint(ctx, cssWidth, cssHeight, {
                grid: view.grid, watermark: view.watermark, dateAxis: view.dateAxis, priceAxis: view.priceAxis,
              });
            },
            paintOverlay: (ctx, scale) => {
              const painted = frame;
              if (!painted || !exportOverlayRef.current) return;
              const plot = {
                x: painted.plot.x * scale,
                y: painted.plot.y * scale,
                width: painted.plot.width * scale,
                height: painted.plot.height * scale,
              };
              exportOverlayRef.current(ctx, coordinateFrame(cssWidth * scale, cssHeight * scale, plot, painted.domain, painted.time, painted.useLog), scale);
            },
          }, quote, options, width, logo, brand, exportEdition);
        },
      });
    }).catch(error => console.error("[chart] export artwork unavailable:", error));
  }, [data, priceStyle, label, formatValue, exportQuote, rangeLabel, logScale, watermarkLabel, showGridLines, exportEdition]);

  // Expose export function to parent
  useEffect(() => {
    if (exportRef) {
      (exportRef as React.MutableRefObject<(() => void) | null>).current = doExport;
    }
    return () => {
      if (exportRef) (exportRef as React.MutableRefObject<(() => void) | null>).current = null;
    };
  }, [exportRef, doExport]);

  useEffect(() => mountLineChartCanvas({
    data, color, label, formatValue, formatYAxisValue, style, priceStyle, fillIntensity, yAxisSide,
    edgeToEdge, canvasRef, hideValue, hideLabel, showDateAxis, xScaleMode, transitionKey,
    interactive, overlay, overlays, showGridLines, priceGuides, yDomain, noYAxis, logScale,
    rangeLabel, watermarkLabel, watermarkColor, watermarkImage, watermarkAsset, live, yAxisTickUnit,
    yAxisStepCount, markers, annotationBridge, loading, cadence, sessionNow, regularClose,
    observationIntervalMs, hoverRef, liveMarkerRef, cadenceActionRef, onPlotInsetsRef,
    lastInsetsRef, settledMarketFrameRef, activeMarketTransitionRef, lastPulsePointRef,
    exportPainterRef,
  }), [
    data, color, label, formatValue, formatYAxisValue, style, priceStyle, fillIntensity, yAxisSide,
    edgeToEdge, canvasRef, hideValue, hideLabel, showDateAxis, xScaleMode, transitionKey, interactive,
    overlay, overlays, showGridLines, priceGuides, yDomain, noYAxis, logScale, rangeLabel,
    watermarkLabel, watermarkColor, watermarkImage, watermarkAsset, live, yAxisTickUnit,
    yAxisStepCount, markers, annotationBridge, loading, cadence, sessionNow, regularClose,
    observationIntervalMs,
  ]);

  if (!canRenderPriceSeries(data, priceStyle) && !loading) {
    return <span className="placeholder-text">Loading chart...</span>;
  }

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
    <canvas
      ref={canvasRef}
      style={{ width: "100%", height: "100%", display: "block" }}
    />
    {cadence?.onTitleClick && <button ref={cadenceActionRef} type="button" className="ir-cadence-action" aria-label="Open IR Cadence in calendar" onClick={cadence.onTitleClick} />}
    {live && !loading && priceStyle === "candles" && <span ref={liveMarkerRef} aria-hidden="true" className="chart-live-marker is-candle" style={{ color, visibility: "hidden" }} />}
    </div>
  );
}
