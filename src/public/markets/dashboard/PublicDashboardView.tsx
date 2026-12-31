import { dashboardStudyControls } from "../../../shared/components/charts/controls/dashboardStudyControls";
import { cupHandleAvailable } from "@/shared/utils/chart/indicators/patterns/cupHandleAvailability";
import { CHART_RANGES, swatch, type DashboardChartSettings } from "../../../shared/components/charts/controls/dashboardChartSettings";
import type { SnapshotState } from "./PublicDashboard";
import { ChartControls,ChartRangeButtons } from "../../../shared/components/charts/controls/ChartControls";
import { ExportButton } from "../../../shared/components/charts/export/ExportControls";
import { ChartHeader } from "../../../shared/components/charts/controls/header/ChartHeader";
import { AmButton,AmTooltip } from "../../../shared/components/ui";
import { LineChart,type ChartOverlay } from "../../../shared/components/charts/view/LineChart";
import { LiveNumber } from "../../../shared/components/shell/LiveNumber";
import { QuoteChangePill } from "../../../shared/components/views/market/quote/QuoteChangePill";
import type { ChartYAxisSide } from "../../../shared/utils/chart/display/render/appearance/chartAppearance";
import { DashboardChartSkeleton } from "../../../shared/components/charts/controls/header/DashboardChartSkeleton";
import { canRenderPriceSeries,type PricePoint } from "../../../shared/utils/chart/axis/price/chartPriceStyle";
import { MovingAverageMenu } from "../../../shared/components/charts/controls/settings/MovingAverageMenu";
import type { TimeRange } from "../../../shared/support/model/types";
import { formatPriceTick } from "../../../shared/utils/chart/axis/chartAxis";
import { MARKET_DOWN,MARKET_UP } from "../../../shared/support/theme/market/marketColors";
import { activeTradingSegment } from "../../../shared/utils/market/sessions/tradingSessions";
import type { RegularClose } from "../../../shared/utils/market/sessions/quotes/sessionQuote";
import type { SelectedChartWindow } from "../../../shared/utils/chart/series/chartSeriesTiers";
import type { PublicMarketData } from "../../../shared/utils/market/sessions/prices/yahooMarket";
import { SERIES_COLORS, TICKER, formatPriceShort } from "./publicDashboardOptions";
import { PublicTodayPanel } from "./today/PublicTodayPanel";

interface RenderPublicDashboardOptions extends DashboardChartSettings {
  chartInsets: { left: number; right: number; } | null;
  chartYAxisSide: ChartYAxisSide;
  headerChangePercent: number | null;
  displayQuote: { price: number; timestamp: number; previousClose: number | null; regularClose: RegularClose | null; regularChangePercent: number | null; changePercent: number | null; };
  chartRange: TimeRange;
  maAvailable: boolean;
  opexAvailable: boolean;
  priceChartPoints: PricePoint[];
  chartExportRef: React.RefObject<(() => void) | null>;
  setChartRange: React.Dispatch<React.SetStateAction<TimeRange>>;
  snapshot: SnapshotState;
  selectedChartWindow: SelectedChartWindow;
  chartOverlays: ChartOverlay[];
  logOn: boolean;
  chartIsPositive: boolean;
  priceChartRef: React.RefObject<HTMLCanvasElement | null>;
  setChartInsets: React.Dispatch<React.SetStateAction<{ left: number; right: number; } | null>>;
  market: PublicMarketData | null;
  sessionClock: number;
  asOf: number;
  opexMarkers: { x: number; label: string; }[];
}

export function renderPublicDashboard(options: RenderPublicDashboardOptions) {
  const {
    chartInsets, chartYAxisSide, headerChangePercent, displayQuote, chartRange, chartPriceStyle,
    showChartWatermark, showChartGrid, chartFillIntensity, chartOverlayTypes, toggleOverlay, maAvailable,
    opexAvailable, priceChartPoints, chartExportRef, setChartRange, snapshot, selectedChartWindow,
    chartOverlays, logOn, chartIsPositive, priceChartRef, setChartInsets, market,
    sessionClock, asOf, opexMarkers,
  } = options;
  const cupAvailable = cupHandleAvailable(chartRange, selectedChartWindow.bars.length);
  return (
    <div className="main-grid">
      <div className="container container-chart-full">
        {/* The current quote, controls and ranges share one header. */}
        <ChartHeader plotInsets={chartInsets ?? { left: chartYAxisSide === "left" ? 48 : 0, right: chartYAxisSide === "right" ? 48 : 0 }}>
          <div className="chart-header-price">
            <span className={`chart-header-value ${(headerChangePercent ?? 0) >= 0 ? "up" : "down"}`}>
              <LiveNumber value={displayQuote.price} />
            </span>
            <QuoteChangePill value={headerChangePercent} resetKey={chartRange} className="chart-header-change" />
          </div>
          <ChartControls
            {...dashboardStudyControls(options, SERIES_COLORS, cupAvailable)}
            extras={<div className="chart-overlay-btns">{maAvailable && (
                  <MovingAverageMenu
                    kinds={["dma", "sma", "ema"]}
                    label="MA"
                    active={chartOverlayTypes}
                    onToggle={toggleOverlay}
                  />
                )}
                {opexAvailable && (
                  <AmTooltip title="Mark monthly options expirations (3rd Fridays)">
                    <AmButton
                      className={`am-toggle chart-overlay-btn ${chartOverlayTypes.has("opex") ? "active" : ""}`}
                      style={swatch(SERIES_COLORS.opex)}
                      aria-pressed={chartOverlayTypes.has("opex")}
                      onClick={() => toggleOverlay("opex")}
                    >
                      OPEX
                    </AmButton>
                  </AmTooltip>
                )}
                </div>}
            active={[...chartOverlayTypes].some(id => id !== "cup-handle" || cupAvailable)}
            download={<ExportButton className="am-icon-btn chart-export-btn" title="Export 4K PNG" aria-label="Export chart as 4K PNG"
                  disabled={!canRenderPriceSeries(priceChartPoints, chartPriceStyle)} onClick={() => chartExportRef.current?.()} />}
          />
          <ChartRangeButtons ranges={CHART_RANGES} value={chartRange} onChange={setChartRange}/>
        </ChartHeader>
        <div className="container-content chart-content">
          {snapshot === undefined ? (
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
            />
          ) : canRenderPriceSeries(priceChartPoints, chartPriceStyle) ? (
            <LineChart
              data={priceChartPoints}
              priceStyle={chartPriceStyle}
              yAxisSide={chartYAxisSide}
              fillIntensity={chartFillIntensity}
              edgeToEdge
              color={chartIsPositive ? MARKET_UP : MARKET_DOWN}
              regularClose={displayQuote.regularClose}
              label={TICKER}
              formatValue={formatPriceShort}
              formatAxisValue={formatPriceTick}
              canvasRef={priceChartRef}
              onPlotInsets={setChartInsets}
              exportRef={chartExportRef}
              exportQuote={{ price: displayQuote.price ?? priceChartPoints[priceChartPoints.length - 1]?.y ?? null, changePercent: headerChangePercent }}
              hideValue
              hideLabel
              showDateAxis
              xScaleMode="market"
              transitionKey={chartRange}
              interactive
              overlays={chartOverlays}
              rangeLabel={chartRange}
              watermarkLabel={showChartWatermark ? undefined : ""}
              watermarkImage="/brand/usac-chart-logo.png"
              exportEdition="public"
              sessionNow={market ? sessionClock : asOf}
              observationIntervalMs={selectedChartWindow.resolution === "1m" ? 60_000 : selectedChartWindow.resolution === "5m" ? 300_000 : selectedChartWindow.resolution === "15m" ? 900_000 : 3_600_000}
              live={!!market && activeTradingSegment(sessionClock) !== null && sessionClock - priceChartPoints[priceChartPoints.length - 1].x < 5 * 60_000}
              logScale={logOn}
              markers={opexMarkers}
              showGridLines={showChartGrid}
            />
          ) : (
            <span className="placeholder-text">
              {snapshot === null ? "Chart data is unavailable right now." : "No price history for this range."}
            </span>
          )}
        </div>
      </div>
      <PublicTodayPanel market={market} price={displayQuote.price} previousClose={displayQuote.previousClose}
        dailyBars={snapshot?.tiers["1d"] ?? []} now={market ? sessionClock : asOf} />
    </div>
  );
}
