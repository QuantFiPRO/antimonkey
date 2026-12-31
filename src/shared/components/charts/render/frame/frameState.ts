import { layoutAxisLabels } from "../../../../utils/chart/axis/time/chartXAxis";
import type { ActiveMarketTransition } from "../model/types";

export interface CanvasFrameState {
  reduceMotion: boolean;
  transitionPrepared: boolean;
  activeTransition: ActiveMarketTransition | null;
  transitionFrame: number;
  layoutCache: {
    w: number; h: number; pad: { top: number; right: number; bottom: number; left: number };
    cw: number; ch: number; dataLen: number;
    useIntradayTimeAxis: boolean; useTimeXAxis: boolean; useMarketXAxis: boolean;
    marketOpen: number; marketClose: number; xMin: number; xMax: number;
  };
  axisCache: { width: number; labels: ReturnType<typeof layoutAxisLabels> } | null;
}
