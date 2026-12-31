import type { IRCadenceView } from "../../../views/market/historical/IRCadenceChart";
import { useMemo, useRef } from "react";
import { LineChart, type ChartOverlay } from "../../view/LineChart";
import { canRenderPriceSeries, pricePointsForStyle, type ChartPriceStyle } from "../../../../utils/chart/axis/price/chartPriceStyle";
import type { ChartBar } from "../../../../utils/chart/series/chartSeries";
import type { TimeRange } from "../../../../support/model/types";
import { formatPriceTick } from "../../../../utils/chart/axis/chartAxis";
import { DEFAULT_CHART_FILL_INTENSITY, type ChartYAxisSide } from "../../../../utils/chart/display/render/appearance/chartAppearance";

const EMPTY_BARS: ChartBar[] = [];
const formatPrice = (value: number) => `$${value.toFixed(2)}`;
const cachedTime = (time: number) => new Date(time).toLocaleString("en-US", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

/** The real chart, subdued while refreshing. Every visible observation comes from cache. */
export function DashboardChartSkeleton({
  ticker = "UAMY", range, style, showGrid, showWatermark, bars = EMPTY_BARS,
  overlays = [], logScale = false, cadence, label = "Loading chart",
  yAxisSide = "right", fillIntensity = DEFAULT_CHART_FILL_INTENSITY,
}: {
  ticker?: string;
  range: TimeRange;
  style: ChartPriceStyle;
  showGrid: boolean;
  showWatermark: boolean;
  bars?: ChartBar[];
  overlays?: ChartOverlay[];
  logScale?: boolean;
  yAxisSide?: ChartYAxisSide;
  fillIntensity?: number;
  cadence?: IRCadenceView;
  label?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const data = useMemo(() => pricePointsForStyle(bars, style, range), [bars, style, range]);
  const latest = canRenderPriceSeries(data, style) ? data[data.length - 1].x : null;
  return <div className="chart-skeleton" role="status" aria-busy="true" aria-label={label}>
    <div className="chart-skeleton-stage">
      <div className="chart-skeleton-preview" aria-hidden="true">
        <LineChart
          data={data}
          color="#686868"
          label={ticker}
          formatValue={formatPrice}
          formatAxisValue={formatPriceTick}
          canvasRef={canvasRef}
          priceStyle={style}
          yAxisSide={yAxisSide}
          fillIntensity={fillIntensity}
          edgeToEdge
          hideValue
          hideLabel
          showDateAxis
          xScaleMode="market"
          overlays={overlays}
          rangeLabel={range}
          watermarkLabel={showWatermark ? undefined : ""}
          watermarkImage="/brand/usac-chart-logo.png"
          logScale={logScale}
          showGridLines={showGrid}
          cadence={cadence}
          loading
        />
      </div>
      <span className="chart-skeleton-status">{latest == null ? label : `Cached ${cachedTime(latest)} · updating`}</span>
      <div className="chart-skeleton-progress" aria-hidden="true" style={{ left: yAxisSide === "left" ? 48 : 0, right: yAxisSide === "right" ? 48 : 0 }} />
    </div>

  </div>;
}
