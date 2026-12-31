import { CHART_RANGES } from "../../shared/components/charts/controls/dashboardChartSettings";
import { ChartRangeButtons } from "../../shared/components/charts/controls/ChartControls";
import { ChartHeader } from "../../shared/components/charts/controls/header/ChartHeader";
import { formatPrice,formatChange,formatChangePercent } from "../../shared/utils/ui/formatters";
import { LineChart } from "../../shared/components/charts/view/LineChart";
import { LiveNumber } from "../../shared/components/shell/LiveNumber";
import { QuoteChangePill } from "../../shared/components/views/market/quote/QuoteChangePill";
import { DashboardChartSkeleton } from "../../shared/components/charts/controls/header/DashboardChartSkeleton";
import { canRenderPriceSeries } from "../../shared/utils/chart/axis/price/chartPriceStyle";
import { AnnotationToolbar } from "../../shared/support/editing/annotations/editor/controls/Toolbar";
import { AnnotationSurface } from "../../shared/support/editing/annotations/editor/AnnotationSurface";
import { paintAnnotations } from "../../shared/support/editing/annotations/document/export";
import { annotationKey } from "../../shared/support/editing/annotations/tools/interaction";
import { activeTradingSegment } from "../../shared/utils/market/sessions/tradingSessions";
import { formatPriceTick } from "../../shared/utils/chart/axis/chartAxis";
import { MARKET_DOWN,MARKET_UP } from "../../shared/support/theme/market/marketColors";
import { renderDashboardChartControls } from "./DashboardChartControls";
import { cupHandleAvailable } from "@/shared/utils/chart/indicators/patterns/cupHandleAvailability";
import type { useDesktopDashboard } from "./useDesktopDashboard";

/** The renderer reads straight from the dashboard hook, so its props cannot drift from the state. */
type RenderDesktopDashboardOptions = ReturnType<typeof useDesktopDashboard>;

export function renderDesktopDashboard({
  annotations, chartInsets, chartYAxisSide, chartIsPositive, chartHeaderPrice, chartChangePercent,
  chartRange, chartPriceStyle, setChartPriceStyle, showChartWatermark, setShowChartWatermark,
  showChartGrid, setShowChartGrid, setChartYAxisSide, chartFillIntensity, setChartFillIntensity,
  chartLogScale, setChartLogScale, logAvailable, chartOverlayTypes, toggleOverlay,
  intradayRefsAvailable, indicators, shortVolAvailable, engAvailable, maAvailable, opexAvailable,
  irCadenceAvailable, showIrCadence, setShowIrCadence, chartExportRef, setChartRange, chart1DReady,
  selectedChartWindow, chartOverlays, logOn, cadenceView, priceChartPoints, chartPriceIsPositive,
  displayQuote, ticker, formatPriceShort, chartExportQuote, priceChartRef, chartClock, opexMarkers,
  setChartInsets, quote, isPositive,
}: RenderDesktopDashboardOptions) {
  return (
        <div className="main-grid">
          <div className="container container-chart-full" onKeyDown={e => annotationKey(annotations, e, () => false)}>
            {/* Quote, indicators and ranges share one compact header. */}
            <ChartHeader plotInsets={chartInsets ?? { left: chartYAxisSide === "left" ? 48 : 0, right: chartYAxisSide === "right" ? 48 : 0 }}>
              <div className="chart-header-price">
                <span className={`chart-header-value ${chartIsPositive ? "up" : "down"}`}>
                  <LiveNumber value={chartHeaderPrice} />
                </span>
                <QuoteChangePill value={chartChangePercent} resetKey={chartRange} className="chart-header-change" />
              </div>
              {renderDashboardChartControls({
                cupHandleAvailable: cupHandleAvailable(chartRange, selectedChartWindow.bars.length),
                chartPriceStyle, setChartPriceStyle, showChartWatermark, setShowChartWatermark,
                showChartGrid, setShowChartGrid, chartYAxisSide, setChartYAxisSide, chartFillIntensity,
                setChartFillIntensity, chartLogScale, setChartLogScale, logAvailable, chartOverlayTypes,
                toggleOverlay, intradayRefsAvailable, indicators, shortVolAvailable, engAvailable,
                maAvailable, opexAvailable, irCadenceAvailable, showIrCadence, setShowIrCadence,
                annotations, chartExportRef,
              })}
              <ChartRangeButtons ranges={CHART_RANGES} value={chartRange} onChange={setChartRange}/>
              <AnnotationToolbar controller={annotations}/>
            </ChartHeader>
            <div
              className="container-content chart-content"
            >
              {!chart1DReady ? (
                <DashboardChartSkeleton
                  range={chartRange}
                  style={chartPriceStyle}
                  showGrid={showChartGrid}
                  showWatermark={showChartWatermark}
                  yAxisSide={chartYAxisSide}
                  fillIntensity={chartFillIntensity}
                  bars={selectedChartWindow.bars}
                  overlays={chartOverlays}
                  logScale={logOn}
                  cadence={cadenceView}
                  label="Loading current trading session"
                />
              ) : canRenderPriceSeries(priceChartPoints, chartPriceStyle) ? (
                <>
                  <AnnotationSurface controller={annotations} coordinateKey={`${chartRange}:${logOn}:${chartYAxisSide}`}>
                    <LineChart
                      data={priceChartPoints}
                      priceStyle={chartPriceStyle}
                      yAxisSide={chartYAxisSide}
                      fillIntensity={chartFillIntensity}
                      edgeToEdge
                      color={chartPriceIsPositive ? MARKET_UP : MARKET_DOWN}
                      regularClose={displayQuote.regularClose}
                      label={ticker}
                      formatValue={formatPriceShort}
                      formatAxisValue={formatPriceTick}
                      exportQuote={chartExportQuote}
                      canvasRef={priceChartRef}
                      hideValue
                      hideLabel
                      showDateAxis
                      xScaleMode="market"
                      transitionKey={chartRange}
                      interactive
                      overlays={chartOverlays}
                      exportRef={chartExportRef}
                      rangeLabel={chartRange}
                      watermarkLabel={showChartWatermark ? undefined : ""}
                      watermarkImage="/brand/usac-chart-logo.png"
                      live={activeTradingSegment(chartClock) !== null && chartClock - (priceChartPoints[priceChartPoints.length - 1]?.x ?? 0) < 5 * 60_000}
                      sessionNow={chartClock}
                      cadence={cadenceView}
                      observationIntervalMs={selectedChartWindow.resolution === "1m" ? 60_000 : selectedChartWindow.resolution === "5m" ? 300_000 : selectedChartWindow.resolution === "15m" ? 900_000 : 3_600_000}
                      logScale={logOn}
                      markers={opexMarkers}
                      showGridLines={showChartGrid}
                      onPlotInsets={setChartInsets}
                      annotationBridge={annotations.coordinates}
                      onExportOverlay={(context, frame, scale) => {
                        const state = annotations.getSnapshot();
                        paintAnnotations(context, state.document, frame, scale);
                      }}
                    />
                  </AnnotationSurface>

                </>
              ) : quote ? (
                <div className="data-display">
                  <span className={`data-value big ${isPositive ? "up" : "down"}`}>
                    {formatPrice(quote.price)}
                  </span>
                  <span className={`data-sublabel ${isPositive ? "up" : "down"}`}>
                    {formatChange(quote.change)} ({formatChangePercent(quote.changePercent)})
                  </span>
                </div>
              ) : (
                <span className="placeholder-text">Awaiting data...</span>
              )}
            </div>
          </div>
        </div>
  );
}
