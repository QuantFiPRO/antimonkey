import { addDashboardActivityOverlays } from "./dashboardActivityOverlays";
import { useMemo } from "react";
import type { ShortInterestPoint,TimeRange } from "../../../api/markets/market/influxdb";
import type { TwitterPost } from "../../../api/twitter/twitter";
import type { ChartOverlay } from "../../../../shared/components/charts/view/LineChart";
import { SERIES_COLORS } from "./dashboardOverlayStyle";
import type { ChartSnapshot, SelectedChartWindow } from "../../../../shared/utils/chart/series/chartSeries";
import { etSessionKey } from "@/shared/utils/chart/indicators/moving/movingAverages";
import { appendPriceStudies, volumeOverlay } from "@/shared/utils/chart/indicators/chartOverlays";
import { useMovingAverageHistory } from "@/shared/utils/chart/indicators/moving/useMovingAverageHistory";
import type { activeIndicators } from "../../../../shared/utils/chart/indicators/moving/indicatorAvailability";
import type { PricePoint } from "../../../../shared/utils/chart/axis/price/chartPriceStyle";


interface DashboardOverlayInputs {
  fiveMinuteCandles: boolean;
  chartOverlayTypes: Set<string>;
  priceChartPoints: PricePoint[];
  selectedChartWindow: SelectedChartWindow;
  chartRange: TimeRange;
  chartSnapshot: ChartSnapshot;
  irCadencePosts: TwitterPost[];
  shortVolume: ShortInterestPoint[];
  engOn: boolean;
  maAvailable: boolean;
  intradayRefsAvailable: boolean;
  shortVolAvailable: boolean;
  activeOscillators: ReturnType<typeof activeIndicators>;
}

export function useDashboardOverlays({
  chartOverlayTypes, priceChartPoints, selectedChartWindow, chartRange, chartSnapshot,
  irCadencePosts, shortVolume, engOn, maAvailable, intradayRefsAvailable, shortVolAvailable,
  activeOscillators,
  fiveMinuteCandles,
}: DashboardOverlayInputs): ChartOverlay[] {
  const { daily: dailySnapshotSeries, base: maBaseSeries } = useMovingAverageHistory(chartSnapshot, selectedChartWindow, priceChartPoints, maAvailable);

  return useMemo((): ChartOverlay[] => {
    if (chartOverlayTypes.size === 0 || priceChartPoints.length < 2) return [];

    const fmtVol = (v: number) => {
      if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
      if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
      return v.toFixed(0);
    };
    const fmtPrice = (v: number) => `$${v.toFixed(2)}`;
    const result: ChartOverlay[] = [];

    // Daily series are kept by ET session date, so a session the price chart
    // shows is never dropped for a timestamp that falls a few hours outside it.
    const firstKey = etSessionKey(priceChartPoints[0].x);
    const lastKey = etSessionKey(priceChartPoints[priceChartPoints.length - 1].x);
    const inView = (key: string) => key >= firstKey && key <= lastKey;

    // Volume and SHORT % are quiet histograms behind price; ENG keeps its lane.

    if (chartOverlayTypes.has("volume")) {
      const volume = volumeOverlay({
        bars: selectedChartWindow.bars, dailyBars: chartSnapshot.tiers["1d"], intraday: chartRange === "1D", seam: selectedChartWindow.seam,
        color: SERIES_COLORS.volume, formatValue: fmtVol,
      });
      if (volume) result.push(volume);
    }

    addDashboardActivityOverlays({
      engOn, irCadencePosts, inView, result, fmtVol, chartOverlayTypes, shortVolAvailable, shortVolume,
    });

    appendPriceStudies(result, {
      snapshot: chartSnapshot, resolution: selectedChartWindow.resolution, fiveMinuteCandles, chartRange,
      selected: chartOverlayTypes, visible: priceChartPoints, daily: dailySnapshotSeries, base: maBaseSeries,
      maAvailable, intradayRefsAvailable, active: activeOscillators, colors: SERIES_COLORS, formatValue: fmtPrice,
      tier: chartSnapshot.tiers[selectedChartWindow.resolution], bars: selectedChartWindow.bars,
    });

    return result;
  }, [chartOverlayTypes, priceChartPoints, selectedChartWindow.bars, selectedChartWindow.resolution, selectedChartWindow.seam, chartRange, chartSnapshot, dailySnapshotSeries, irCadencePosts, shortVolume, engOn, maAvailable, maBaseSeries, intradayRefsAvailable, shortVolAvailable, activeOscillators.bb, activeOscillators.rsi, fiveMinuteCandles]);
}
