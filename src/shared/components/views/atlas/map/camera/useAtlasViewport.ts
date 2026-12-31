import { useEffect,useLayoutEffect } from "react";
import { ATLAS_SITE_BY_ID,type AtlasRegionId } from "../../../../../data/atlas/atlas";
import { baseZoom,clampCamera,cameraRevealing,projectLonLat,type Camera,type Viewport } from "../../../../../utils/features/atlas/geo/atlasGeo";
import { loadCoarseLayer,loadFineLayer,loadStateLines,type BasemapLayer } from "../../../../../utils/features/atlas/geo/atlasBasemap";
import { NARROW_START,opensOnRegion,restsOn,REVEAL_MARGIN } from "./atlasCameraPreferences";

interface UseAtlasViewportOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  vpRef: React.RefObject<Viewport | null>;
  setVp: React.Dispatch<React.SetStateAction<Viewport | null>>;
  cameraRef: React.RefObject<Camera | null>;
  scopeCamera: (view: Viewport, id: AtlasRegionId | null) => Camera;
  scopeRef: React.RefObject<AtlasRegionId | null>;
  commit: (cam: Camera) => void;
  revealRef: React.RefObject<{ id: string; until: number; } | null>;
  onRegionRef: React.RefObject<(id: AtlasRegionId) => void>;
  setCoarse: React.Dispatch<React.SetStateAction<BasemapLayer | null>>;
  setBasemapFailed: React.Dispatch<React.SetStateAction<boolean>>;
  setStateLines: React.Dispatch<React.SetStateAction<string | null>>;
  setFine: React.Dispatch<React.SetStateAction<BasemapLayer | null>>;
  stopMotion: () => void;
  settleTimer: React.RefObject<number | null>;
  deselectTimer: React.RefObject<number | null>;
}

export function useAtlasViewport({
  containerRef, vpRef, setVp, cameraRef, scopeCamera, scopeRef, commit, revealRef,
  onRegionRef, setCoarse, setBasemapFailed, setStateLines, setFine, stopMotion, settleTimer,
  deselectTimer,
}: UseAtlasViewportOptions) {
  // site rail away. A view still resting on its scope's frame (the world, or
  // a region) is framed again for the new size, so a region never ends up
  // cropped; any other view keeps its centre and its zoom relative to the
  // world, so it does not jump.
  //
  // A layout effect, so the first camera is in place before the first paint.
  // A page narrower than a desktop opens straight on the western US: framed
  // here and announced to the tabs in the same pass, so the world never shows.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const next = { width: Math.max(1, Math.round(el.clientWidth)), height: Math.max(1, Math.round(el.clientHeight)) };
      const prev = vpRef.current;
      if (prev && prev.width === next.width && prev.height === next.height) return;
      vpRef.current = next;
      setVp(next);
      const cam = cameraRef.current;
      if (!cam && scopeRef.current === null && opensOnRegion(el.closest(".atlas-page")?.clientWidth ?? el.clientWidth)) {
        commit(scopeCamera(next, NARROW_START));
        onRegionRef.current(NARROW_START);
        return;
      }
      if (!cam || !prev || restsOn(cam, scopeCamera(prev, scopeRef.current))) commit(scopeCamera(next, scopeRef.current));
      else commit(clampCamera({ cx: cam.cx, cy: cam.cy, k: (cam.k / baseZoom(prev)) * baseZoom(next) }, next));
      // A pick that opened the rail: the site just clicked must not end up under it.
      const reveal = revealRef.current;
      revealRef.current = null;
      const site = reveal && performance.now() <= reveal.until ? ATLAS_SITE_BY_ID.get(reveal.id) : undefined;
      if (site && cameraRef.current) commit(cameraRevealing(cameraRef.current, next, projectLonLat(site.at), REVEAL_MARGIN));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [commit, scopeCamera]);

  // Base map: the coarse coast first for a fast first paint, then the state
  // lines and the fine coast once the page has had a moment.
  useEffect(() => {
    let alive = true;
    loadCoarseLayer()
      .then((layer) => alive && setCoarse(layer))
      .catch((error) => {
        console.error("[Atlas] base map unavailable:", error);
        if (alive) setBasemapFailed(true);
      });
    loadStateLines()
      .then((lines) => alive && setStateLines(lines))
      .catch((error) => console.error("[Atlas] state lines unavailable:", error));
    const later = window.setTimeout(() => {
      loadFineLayer()
        .then((layer) => alive && setFine(layer))
        .catch((error) => console.error("[Atlas] fine coastline unavailable:", error));
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(later);
    };
  }, []);

  useEffect(
    () => () => {
      stopMotion();
      if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
      if (deselectTimer.current !== null) window.clearTimeout(deselectTimer.current);
    },
    [stopMotion],
  );

  return {

  };
}
