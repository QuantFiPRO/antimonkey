import type { CSSProperties, Dispatch, SetStateAction } from "react";
import type { ChartPriceStyle } from "../../../utils/chart/axis/price/chartPriceStyle";
import type { ChartYAxisSide } from "../../../utils/chart/display/render/appearance/chartAppearance";
import type { TimeRange } from "../../../support/model/types";

export const CHART_RANGES: TimeRange[] = ["1D", "1W", "1M", "3M", "6M", "9M", "1Y", "2Y", "3Y", "5Y", "10Y", "15Y", "MAX"];
export const swatch = (color: string) => ({ "--swatch": color }) as CSSProperties;

export interface DashboardChartSettings {
  chartPriceStyle: ChartPriceStyle;
  setChartPriceStyle: Dispatch<SetStateAction<ChartPriceStyle>>;
  showChartWatermark: boolean;
  setShowChartWatermark: Dispatch<SetStateAction<boolean>>;
  showChartGrid: boolean;
  setShowChartGrid: Dispatch<SetStateAction<boolean>>;
  chartYAxisSide: ChartYAxisSide;
  setChartYAxisSide: Dispatch<SetStateAction<ChartYAxisSide>>;
  chartFillIntensity: number;
  setChartFillIntensity: Dispatch<SetStateAction<number>>;
  chartLogScale: boolean;
  setChartLogScale: Dispatch<SetStateAction<boolean>>;
  logAvailable: boolean;
  chartOverlayTypes: Set<string>;
  toggleOverlay: (id: string) => void;
  intradayRefsAvailable: boolean;
  indicators: { rsi: boolean; bb: boolean; };
}
