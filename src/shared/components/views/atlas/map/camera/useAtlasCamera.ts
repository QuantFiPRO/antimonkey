import { reduceMotion } from "./atlasCameraPreferences";
import { useAtlasPointerGestures } from "./useAtlasPointerGestures";
import { useAtlasViewport } from "./useAtlasViewport";
import {
useCallback,useImperativeHandle,
useRef,
useState
} from "react";
import { ATLAS_REGION_BY_ID,ATLAS_SITES,ATLAS_SITE_BY_ID,type AtlasRegionId } from "../../../../../data/atlas/atlas";
import {
baseZoom,
clampCamera,fitBox,
flightPath,lonLatBox,pointsBox,
projectLonLat,
relativeZoom,
sameCamera,worldViewCamera,
zoomAround,
type Box,
type Camera,
type Point,
type Viewport
} from "../../../../../utils/features/atlas/geo/atlasGeo";
import { type BasemapLayer } from "../../../../../utils/features/atlas/geo/atlasBasemap";
import { atlasLayerForSite } from "../../../../../utils/features/atlas/atlasStrategy";
import type { AtlasMapProps } from "../atlasMapTypes";

/** Region frames sit this far inside the map edge. */
const FRAME_PADDING = 36;
/** A site focus lands at least this deep, relative to the world… */
const FOCUS_MIN = 10;
/** …and never deeper than this. */
const FOCUS_MAX = 24;
/** A resize this long after `keepInView` is someone else's, not the rail opening. */
const REVEAL_WINDOW_MS = 600;
/** Quiet time after the last move before labels and fine detail come back. */
const SETTLE_MS = 180;

/**
 * The footprint the World tab keeps in view: every site outside the archive
 * layer, whichever filters are on, so the world frame never shifts with them.
 */
const WORLD_CONTENT: Box = pointsBox(
  ATLAS_SITES.filter((site) => atlasLayerForSite(site) !== "archive").map((site) => projectLonLat(site.at)),
);



const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);



interface UseAtlasCameraOptions {
  scope: AtlasMapProps["scope"];
  onSelect: AtlasMapProps["onSelect"];
  selectedId: AtlasMapProps["selectedId"];
  onRegion: AtlasMapProps["onRegion"];
  ref: AtlasMapProps["ref"];
}

export function useAtlasCamera({
  scope, onSelect, selectedId, onRegion, ref,
}: UseAtlasCameraOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const [vp, setVp] = useState<Viewport | null>(null);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [moving, setMoving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [coarse, setCoarse] = useState<BasemapLayer | null>(null);
  const [fine, setFine] = useState<BasemapLayer | null>(null);
  const [stateLines, setStateLines] = useState<string | null>(null);
  const [basemapFailed, setBasemapFailed] = useState(false);

  const vpRef = useRef<Viewport | null>(null);
  const cameraRef = useRef<Camera | null>(null);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  /** The site the next resize keeps on screen, until when. */
  const revealRef = useRef<{ id: string; until: number } | null>(null);
  const settleTimer = useRef<number | null>(null);
  /** A click on open map deselects only once it is clearly not half a double-click. */
  const deselectTimer = useRef<number | null>(null);
  const motionFrame = useRef<number | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const onRegionRef = useRef(onRegion);
  onRegionRef.current = onRegion;
  const suppressGestureClick = useRef(false);
  const gesture = useRef<
    | { type: "drag"; id: number; last: Point; start: Point; moved: boolean; hit: boolean; samples: { t: number; p: Point }[] }
    | { type: "pinch"; start: Camera; distance: number; mid: Point }
    | null
  >(null);

  const commit = useCallback((cam: Camera) => {
    cameraRef.current = cam;
    setCamera(cam);
  }, []);

  const markMoving = useCallback(() => {
    setMoving(true);
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      settleTimer.current = null;
      setMoving(false);
    }, SETTLE_MS);
  }, []);

  const stopMotion = useCallback(() => {
    if (motionFrame.current !== null) cancelAnimationFrame(motionFrame.current);
    motionFrame.current = null;
  }, []);

  const flyTo = useCallback(
    (target: Camera) => {
      const view = vpRef.current;
      const from = cameraRef.current;
      if (!view || !from) return;
      stopMotion();
      const to = clampCamera(target, view);
      if (sameCamera(from, to)) return;
      if (reduceMotion()) {
        commit(to);
        markMoving();
        return;
      }
      const path = flightPath(from, to, view);
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / path.duration);
        commit(path.at(easeInOutCubic(t)));
        markMoving();
        motionFrame.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      motionFrame.current = requestAnimationFrame(step);
    },
    [commit, markMoving, stopMotion],
  );

  const scopeCamera = useCallback((view: Viewport, id: AtlasRegionId | null): Camera => {
    const region = id ? ATLAS_REGION_BY_ID.get(id) : undefined;
    return region ? fitBox(lonLatBox(region.bounds), view, FRAME_PADDING) : worldViewCamera(view, WORLD_CONTENT);
  }, []);

  const zoomCentre = useCallback(
    (factor: number) => {
      const view = vpRef.current;
      const cam = cameraRef.current;
      if (!view || !cam) return;
      flyTo(zoomAround(cam, view, [view.width / 2, view.height / 2], factor));
    },
    [flyTo],
  );

  const resetView = useCallback(() => {
    const view = vpRef.current;
    if (view) flyTo(scopeCamera(view, scopeRef.current));
  }, [flyTo, scopeCamera]);

  useImperativeHandle(
    ref,
    () => ({
      frameWorld() {
        const view = vpRef.current;
        if (view) flyTo(worldViewCamera(view, WORLD_CONTENT));
      },
      frameRegion(id) {
        const view = vpRef.current;
        if (view) flyTo(scopeCamera(view, id));
      },
      focusSite(id) {
        const view = vpRef.current;
        const cam = cameraRef.current;
        const site = ATLAS_SITE_BY_ID.get(id);
        if (!view || !cam || !site) return;
        const [cx, cy] = projectLonLat(site.at);
        const rel = Math.min(FOCUS_MAX, Math.max(FOCUS_MIN, relativeZoom(cam, view)));
        flyTo({ cx, cy, k: baseZoom(view) * rel });
      },
      keepInView(id) {
        revealRef.current = { id, until: performance.now() + REVEAL_WINDOW_MS };
      },
    }),
    [flyTo, scopeCamera],
  );

  // Size: follow the container — a window resize, or the page folding its
  useAtlasViewport({
    containerRef, vpRef, setVp, cameraRef, scopeCamera, scopeRef, commit, revealRef,
    onRegionRef, setCoarse, setBasemapFailed, setStateLines, setFine, stopMotion, settleTimer,
    deselectTimer,
  });

  // Wheel zoom around the pointer. Registered natively because React's wheel
  // listener is passive and could not keep the page from scrolling.
  const {
    updateReadout, onPointerDown, onPointerMove, endPointer, onDoubleClick,
  } = useAtlasPointerGestures({
    containerRef, vpRef, cameraRef, stopMotion, commit, markMoving, zoomCentre, resetView, readoutRef,
    pointers, suppressGestureClick, deselectTimer, gesture, setDragging, selectedRef, onSelectRef,
    motionFrame, flyTo,
  });


  return {
    containerRef, readoutRef, vp, camera, moving, dragging, coarse, fine, stateLines, basemapFailed,
    vpRef, suppressGestureClick, flyTo, zoomCentre, resetView, updateReadout, onPointerDown,
    onPointerMove, endPointer, onDoubleClick,
  };
}
