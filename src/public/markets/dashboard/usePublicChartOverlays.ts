import type { SnapshotState } from "./PublicDashboard";
import { useMemo } from "react";
import type { ChartOverlay } from "../../../shared/components/charts/view/LineChart";
import type { TimeRange } from "../../../shared/support/model/types";
import { appendPriceStudies, volumeOverlay } from "@/shared/utils/chart/indicators/chartOverlays";
import { useMovingAverageHistory } from "@/shared/utils/chart/indicators/moving/useMovingAverageHistory";
import { opexMarkersBetween } from "./publicDashboardModel";
import type { SelectedChartWindow } from "../../../shared/utils/chart/series/chartSeriesTiers";
import type { PricePoint } from "../../../shared/utils/chart/axis/price/chartPriceStyle";
import { formatPriceShort, SERIES_COLORS, formatVolumeShort } from "./publicDashboardOptions";

interface UsePublicChartOverlaysOptions {
  fiveMinuteCandles: boolean;
  snapshot: SnapshotState;
  selectedChartWindow: SelectedChartWindow;
  maAvailable: boolean;
  priceChartPoints: PricePoint[];
  chartOverlayTypes: Set<string>;
  chartRange: TimeRange;
  intradayRefsAvailable: boolean;
  activeOscillators: { rsi: boolean; bb: boolean; };
  opexAvailable: boolean;
}

export function usePublicChartOverlays({
  snapshot, selectedChartWindow, maAvailable, priceChartPoints, chartOverlayTypes, chartRange,
  intradayRefsAvailable, activeOscillators, opexAvailable,
  fiveMinuteCandles,
}: UsePublicChartOverlaysOptions) {
  const { daily: dailySnapshotSeries, base: maBaseSeries } = useMovingAverageHistory(snapshot, selectedChartWindow, priceChartPoints, maAvailable);

  const chartOverlays = useMemo((): ChartOverlay[] => {
    if (!snapshot || chartOverlayTypes.size === 0 || priceChartPoints.length < 2) return [];
    const fmtPrice = formatPriceShort;
    const result: ChartOverlay[] = [];

    if (chartOverlayTypes.has("volume")) {
      const volume = volumeOverlay({
        bars: selectedChartWindow.bars, dailyBars: snapshot.tiers["1d"], intraday: chartRange === "1D", seam: selectedChartWindow.seam,
        color: SERIES_COLORS.volume, formatValue: formatVolumeShort,
      });
      if (volume) result.push(volume);
    }

    appendPriceStudies(result, {
      snapshot, resolution: selectedChartWindow.resolution, fiveMinuteCandles, chartRange,
      selected: chartOverlayTypes, visible: priceChartPoints, daily: dailySnapshotSeries, base: maBaseSeries,
      maAvailable, intradayRefsAvailable, active: activeOscillators, colors: SERIES_COLORS, formatValue: fmtPrice,
      tier: snapshot.tiers[selectedChartWindow.resolution], bars: selectedChartWindow.bars,
    });

    return result;
  }, [snapshot, chartOverlayTypes, priceChartPoints, selectedChartWindow, chartRange, dailySnapshotSeries, maAvailable, maBaseSeries, intradayRefsAvailable, activeOscillators.bb, activeOscillators.rsi, fiveMinuteCandles]);

  const opexMarkers = useMemo(() => {
    if (!chartOverlayTypes.has("opex") || !opexAvailable || priceChartPoints.length < 2) return [];
    return opexMarkersBetween(priceChartPoints[0].x, priceChartPoints[priceChartPoints.length - 1].x);
  }, [chartOverlayTypes, opexAvailable, priceChartPoints]);

  return {
    chartOverlays, opexMarkers,
  };
}
