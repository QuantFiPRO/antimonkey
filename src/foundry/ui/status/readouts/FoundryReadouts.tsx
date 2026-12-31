import { useEffect,useLayoutEffect,useMemo,useState,type RefObject } from "react";
import { FOUNDRY_LEDGER,REPORTED_THROUGH } from "../../../../shared/data/foundryLedger";
import { ROUTES,ROUTE_ORDER,routeProgress,type RouteProgress } from "../../../operations/playback/routes/routes";
import { CAPACITY_ANCHOR,CAPACITY_ANGLE,groundToPlan,groundToScreen } from "../../../procedural/terrain/layout/layout";
import { capacityExplanation,capacityLines,companyCapacity } from "../../../operations/production/capacity/capacity";
import type { RouteId } from "../../../operations/types";
import { NOTICE_LAYOUT,noticePlacement,samePlacement,type NoticePlacement } from "./overlay";
import type { FoundrySceneMode } from "../../../procedural/scene/state/sceneMode";
import type { SceneProjection } from "../../../blender/camera/blenderCamera";

/** Progress objects are stable while nothing about the route changes, so the scene does not re-render at 10 Hz. */
export function useRouteProgress(at: number): Record<RouteId, RouteProgress> {
  const raw = Object.fromEntries(ROUTE_ORDER.map(id => [id, routeProgress(ROUTES[id], at, FOUNDRY_LEDGER)])) as Record<RouteId, RouteProgress>;
  const key = ROUTE_ORDER.map(id => `${raw[id].reachable}:${raw[id].stages.join(",")}:${raw[id].window?.id ?? ""}`).join("|");
  // The key captures everything the scene reads from progress.
  return useMemo(() => raw, [key]);
}
/**
 * Keeps the notice centred on the whole panel: measures the feed-source strip and the compass
 * whenever the panel or the strip change size (sidebar, checklist rail, a route appearing).
 */
export function useNoticePlacement(page: RefObject<HTMLElement | null>) {
  const [placement, setPlacement] = useState<NoticePlacement>({ top: NOTICE_LAYOUT.top, width: NOTICE_LAYOUT.maxWidth, inBand: true });
  useLayoutEffect(() => {
    const node = page.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const box = node.getBoundingClientRect(), band = node.querySelector(".foundry-top")?.getBoundingClientRect();
      const tabs = node.querySelector(".foundry-routes")?.getBoundingClientRect(), compass = node.querySelector<HTMLElement>(".foundry-top-end");
      const left = tabs && tabs.width > 0 ? tabs.right - box.left : NOTICE_LAYOUT.edge;
      const right = compass && compass.offsetWidth > 0 ? compass.getBoundingClientRect().left - box.left : box.width - NOTICE_LAYOUT.edge;
      const next = noticePlacement(box.width, left, right, band ? band.bottom - box.top : 56);
      setPlacement(previous => (samePlacement(previous, next) ? previous : next));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const tabs = node.querySelector(".foundry-routes");
    if (tabs) observer.observe(tabs);
    measure();
    return () => observer.disconnect();
  }, [page]);
  return placement;
}
/** The panel's size, so map-pinned overlays follow the same zoom as the canvas. */
export function useSize(element: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = element.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => setSize(previous => previous.width === node.clientWidth && previous.height === node.clientHeight ? previous : { width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [element]);
  return size;
}
/**
 * Company nameplate. In the reconstruction it is pinned to the expansion hall's ridge with a
 * short leader, and only once the expansion's furnaces are reported installed: before that a
 * label on the new building would imply the new plant was producing. It states nameplate,
 * never output, utilization or operating lines (those stay in the commissioning callout).
 */
export function showsBlenderNameplate(installedFurnaces: number | null, commissioningCallout: boolean) {
  return installedFurnaces !== null && !commissioningCallout;
}
export function CapacityReadout({ at, width, height, mode, projection, installedFurnaces = null, callout = false }: { at: number; width: number; height: number; mode: FoundrySceneMode; projection: SceneProjection | null; installedFurnaces?: number | null; callout?: boolean }) {
  const capacity = companyCapacity(at, REPORTED_THROUGH);
  if (!(width > 0 && height > 0) || capacity.tonsPerMonth <= 0) return null;
  if (mode === "blender" && !showsBlenderNameplate(installedFurnaces, callout)) return null;
  // Pinned with the same mapping as whatever is drawn: the WebGL camera, or the static plan.
  const anchor = mode === "blender" ? projection?.capacity : (mode === "plan" ? groundToPlan : groundToScreen)(CAPACITY_ANCHOR, width, height);
  if (!anchor || ("visible" in anchor && !anchor.visible)) return null;
  const { left, top } = anchor;
  const explanation = capacityExplanation(capacity);
  if (mode === "blender") return <div className={`foundry-capacity is-pinned${capacity.projected ? " is-projected" : ""}`} style={{ left, top }} role="note" aria-label={explanation} title={explanation}>
    <span>{capacity.projected ? "Company nameplate · projected" : "Company nameplate"}</span>{capacityLines(capacity).map(line => <strong key={line}>{line}</strong>)}
  </div>;
  return <div className={`foundry-capacity${capacity.projected ? " is-projected" : ""}`} style={{ left, top, transform: `translate(-50%, -50%) rotate(${CAPACITY_ANGLE}rad)` }} role="note" aria-label={explanation} title={explanation}>
    <span>{capacity.projected ? "Nameplate · projected" : "Nameplate"}</span>{capacityLines(capacity).map(line => <strong key={line}>{line}</strong>)}
  </div>;
}
/** Point the view dial's camera dot at a bearing (degrees clockwise from north). */
export function showBearing(node: SVGSVGElement | null, bearing: number | null) {
  if (node && bearing !== null) node.style.setProperty("--camera", `${bearing}deg`);
}
