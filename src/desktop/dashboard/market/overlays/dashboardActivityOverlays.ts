import type { ShortInterestPoint } from "../../../api/markets/market/influxdb";
import type { TwitterPost } from "../../../api/twitter/twitter";
import type { ChartOverlay } from "../../../../shared/components/charts/view/LineChart";
import { buildDayStats } from "../../../../shared/utils/features/twitter/analytics/twitterAnalytics";
import { midSession,SERIES_COLORS } from "./dashboardOverlayStyle";

interface AddDashboardActivityOverlaysOptions {
  engOn: boolean;
  irCadencePosts: TwitterPost[];
  inView: (key: string) => boolean;
  result: ChartOverlay[];
  fmtVol: (v: number) => string;
  chartOverlayTypes: Set<string>;
  shortVolAvailable: boolean;
  shortVolume: ShortInterestPoint[];
}

export function addDashboardActivityOverlays({
  engOn, irCadencePosts, inView, result, fmtVol, chartOverlayTypes, shortVolAvailable, shortVolume,
}: AddDashboardActivityOverlaysOptions) {
    // @NYSE_UAMY daily engagements from the local post store — the same data the
    // Twitter page charts, drawn against the price so an IR push and the tape
    // can be read together. Days with no post are absent rather than zeroed, so
    // a quiet week does not read as a flat run of real zeros — and a week with
    // a single post day still draws that one bar.
    if (engOn) {
      const engData = [...buildDayStats(irCadencePosts).values()]
        .filter((day) => inView(day.dateKey))
        .map((day) => ({ x: midSession(day.dateKey), y: day.engagements }))
        .sort((a, b) => a.x - b.x);
      if (engData.length >= 1) {
        result.push({
          data: engData,
          color: SERIES_COLORS.eng,
          label: "Engagements",
          formatValue: (v: number) => fmtVol(v),
          formatAxisValue: (v: number) => fmtVol(v),
          axisLabel: "ENG",
          axisTickUnit: 1,
          style: "bars",
          daily: true,
          behindPrice: true,
          compactScale: true,
          heightShare: 0.40,
          domain: [0, Math.max(1, ...engData.map(p => p.y)) * 1.08],
        });
      }
    }

    // FINRA off-exchange short volume as a share of the day's total. Daily
    // resolution, so it is only drawn on ranges whose own bars are daily or
    // coarser — on an intraday chart it would be one flat step. Drawn as a
    // histogram inside the price plot (independent 0–100% scale, behind the
    // line) so price stays the dominant layer.
    if (chartOverlayTypes.has("shortvol") && shortVolAvailable) {
      const shortData = shortVolume
        .map((point) => ({ key: point.time.slice(0, 10), y: point.shortVolumeRatio * 100 }))
        .filter((point) => inView(point.key) && Number.isFinite(point.y))
        .map((point) => ({ x: midSession(point.key), y: point.y }))
        .sort((a, b) => a.x - b.x);
      if (shortData.length >= 1) {
        result.push({
          data: shortData,
          color: SERIES_COLORS.shortvol,
          label: "Short vol %",
          formatValue: (v: number) => `${v.toFixed(1)}%`,
          formatAxisValue: (v: number) => `${v.toFixed(0)}%`,
          axisLabel: "SHORT %",
          style: "bars",
          daily: true,
          behindPrice: true,
          hideAxisTitle: true,
          domain: [0, 100],
          lastValueTag: true,
        });
      }
    }
}
