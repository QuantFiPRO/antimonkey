import type { RefObject } from "react";
import type { PricePoint } from "../../../../utils/chart/axis/price/chartPriceStyle";
import {
  buildMarketCoordinates,
  captureTransitionLayers,
  domainOf,
  fullMarketSessionDomain,
  type ChartDomain,
  type MarketPoint,
} from "../../../../utils/chart/display/render/transition/chartTransition";
import type { observationRuns, SessionModel } from "../../../../utils/market/sessions/tradingSessions";
import type { RegularClose } from "../../../../utils/market/sessions/quotes/sessionQuote";
import type { ActiveMarketTransition, SettledMarketFrame, MarketPathLayer } from "./types";

const RANGE_TRANSITION_MS = 350;

interface ChartTransitionOptions {
  targetMarketDomain: ChartDomain | null;
  useMarketSpacing: boolean;
  transitionKey: string | undefined;
  reduceMotion: boolean;
  activeMarketTransitionRef: RefObject<ActiveMarketTransition | null>;
  settledMarketFrameRef: RefObject<SettledMarketFrame | null>;
  seriesRuns: (points: readonly { x: number }[]) => ReturnType<typeof observationRuns>;
  sessionCoordinates: <T extends MarketPoint>(points: T[], model?: SessionModel | null, inUnion?: boolean) => T[];
  data: PricePoint[];
  session: SessionModel | null;
  isIntraday: boolean;
  regularClose: RegularClose | null | undefined;
  color: string;
}

export function prepareChartTransition({
  targetMarketDomain, useMarketSpacing, transitionKey, reduceMotion, activeMarketTransitionRef,
  settledMarketFrameRef, seriesRuns, sessionCoordinates, data, session, isIntraday, regularClose,
  color,
}: ChartTransitionOptions): ActiveMarketTransition | null {
  let activeTransition: ActiveMarketTransition | null;
  const now = performance.now();

  if (!targetMarketDomain || !useMarketSpacing || !transitionKey || reduceMotion) {
    activeTransition = null;
    activeMarketTransitionRef.current = null;
  } else {
    const running = activeMarketTransitionRef.current;
    const settled = settledMarketFrameRef.current;
    let sourceLayers: MarketPathLayer[] = [];
    let fromDomain: ChartDomain | null = null;
    let duration = RANGE_TRANSITION_MS;

    if (running) {
      sourceLayers = captureTransitionLayers(
        running.layers.map((layer) => ({ value: layer, opacity: layer.opacity })),
        {
          data: running.targetData,
          points: running.target,
          color: running.targetColor,
          opacity: 1,
          session: running.session,
          regularClose: running.regularClose,
          runs: running.session ? seriesRuns(running.targetData) : undefined,
        },
        running.progress,
      ).map(({ value, opacity }) => ({ ...value, opacity }));
      fromDomain = running.currentDomain;
      if (running.key === transitionKey) {
        duration = Math.max(0, running.startedAt + running.duration - now);
      }
    } else if (settled && settled.key !== transitionKey) {
      sourceLayers = [{
        data: settled.data,
        points: sessionCoordinates(buildMarketCoordinates(settled.data), settled.session),
        session: settled.session,
        regularClose: settled.regularClose,
        runs: settled.session ? seriesRuns(settled.data) : undefined,
        color: settled.color,
        opacity: 1,
      }];
      fromDomain = settled.domain;
    }

    if (sourceLayers.length > 0 && fromDomain && duration > 0) {
      const union = buildMarketCoordinates([
        ...sourceLayers.flatMap((layer) => layer.data),
        ...data,
      ]);
      let cursor = 0;
      const recoordinatedLayers = sourceLayers.map((layer) => {
        const points = union.slice(cursor, cursor + layer.data.length);
        cursor += layer.data.length;
        return { ...layer, points: sessionCoordinates(points, layer.session, true) };
      });
      const target = sessionCoordinates(union.slice(cursor), session, true);
      const oldAnchor = sourceLayers[0].points[0].marketX;
      const newAnchor = recoordinatedLayers[0].points[0].marketX;
      const coordinateShift = newAnchor - oldAnchor;
      const shiftedFrom = {
        ...fromDomain,
        xMin: fromDomain.xMin + coordinateShift,
        xMax: fromDomain.xMax + coordinateShift,
      };
      const targetXDomain = isIntraday
        ? fullMarketSessionDomain(target)
        : domainOf(target);

      activeTransition = {
        key: transitionKey,
        session,
        regularClose,
        layers: recoordinatedLayers,
        targetData: data.map((point) => ({ ...point })),
        target,
        targetColor: color,
        from: shiftedFrom,
        to: {
          ...targetXDomain,
          yMin: targetMarketDomain.yMin,
          yMax: targetMarketDomain.yMax,
        },
        startedAt: now,
        duration,
        progress: 0,
        currentDomain: shiftedFrom,
      };
      activeMarketTransitionRef.current = activeTransition;
    } else {
      activeTransition = null;
      activeMarketTransitionRef.current = null;
    }
  }
  return activeTransition;
}
