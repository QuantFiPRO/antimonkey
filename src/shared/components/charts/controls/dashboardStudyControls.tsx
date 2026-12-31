import { AmButton, AmTooltip } from "../../ui";
import { ChartSettings } from "./settings/ChartSettings";
import { swatch, type DashboardChartSettings } from "./dashboardChartSettings";
import { SetupStudyButtons } from "./settings/SetupStudyButtons";
import { CUP_HANDLE_COLOR, CUP_HANDLE_TITLE } from "../../../utils/chart/indicators/patterns/cupHandleOverlays";

export function dashboardStudyControls({
  chartPriceStyle, setChartPriceStyle, showChartWatermark, setShowChartWatermark,
  showChartGrid, setShowChartGrid, chartYAxisSide, setChartYAxisSide,
  chartFillIntensity, setChartFillIntensity, chartLogScale, setChartLogScale,
  logAvailable, chartOverlayTypes, toggleOverlay, intradayRefsAvailable, indicators,
}: DashboardChartSettings, colors: Record<"volume" | "vwap" | "bb" | "rsi", string>, cupHandleAvailable: boolean) {
  const toggle = (id: keyof typeof colors, label: string, available = true) => (
    <AmButton className={`am-toggle chart-overlay-btn ${chartOverlayTypes.has(id) ? "active" : ""}`}
      style={swatch(colors[id])} aria-pressed={chartOverlayTypes.has(id)}
      disabled={!available} onClick={() => toggleOverlay(id)}>{label}</AmButton>
  );
  return {
    settings: <ChartSettings style={chartPriceStyle} onStyle={setChartPriceStyle}
      watermark={showChartWatermark} onWatermark={setShowChartWatermark}
      grid={showChartGrid} onGrid={setShowChartGrid}
      yAxisSide={chartYAxisSide} onYAxisSide={setChartYAxisSide}
      fillIntensity={chartFillIntensity} onFillIntensity={setChartFillIntensity}
      log={chartLogScale} onLog={setChartLogScale} logAvailable={logAvailable} />,
    volume: toggle("volume", "Vol"),
    studies: <div className="chart-overlay-btns">
      {intradayRefsAvailable && <AmTooltip title="Session VWAP from the 1-minute bars">{toggle("vwap", "VWAP")}</AmTooltip>}
      <AmTooltip title={indicators.bb ? "Bollinger Bands (20, 2)" : "Bollinger Bands need 21 bars"}>
        <span>{toggle("bb", "BB", indicators.bb)}</span>
      </AmTooltip>
      <AmTooltip title={indicators.rsi ? "RSI (14) in the lower chart pane" : "RSI needs 16 bars"}>
        <span>{toggle("rsi", "RSI", indicators.rsi)}</span>
      </AmTooltip>
      <SetupStudyButtons selected={chartOverlayTypes} toggle={toggleOverlay} />
      {cupHandleAvailable && <AmTooltip title={`${CUP_HANDLE_TITLE}. Fits one broad, recent setup to this range; no overlay when none qualifies. Try 3M–1Y for larger formations.`}>
        <AmButton className={`am-toggle chart-overlay-btn ${chartOverlayTypes.has("cup-handle") ? "active" : ""}`}
          style={swatch(CUP_HANDLE_COLOR)} aria-label={CUP_HANDLE_TITLE}
          aria-pressed={chartOverlayTypes.has("cup-handle")} onClick={() => toggleOverlay("cup-handle")}>C&amp;H</AmButton>
      </AmTooltip>}
    </div>,
  };
}
