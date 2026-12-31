import { useEffect,type MouseEvent as ReactMouseEvent,type PointerEvent as ReactPointerEvent } from "react";
import { formatLonLat,invertPoint,panBy,toPlane,zoomAround,type Camera,type Point,type Viewport } from "../../../../../utils/features/atlas/geo/atlasGeo";
import { reduceMotion } from "./atlasCameraPreferences";

interface UseAtlasPointerGesturesOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  vpRef: React.RefObject<Viewport | null>;
  cameraRef: React.RefObject<Camera | null>;
  stopMotion: () => void;
  commit: (cam: Camera) => void;
  markMoving: () => void;
  zoomCentre: (factor: number) => void;
  resetView: () => void;
  readoutRef: React.RefObject<HTMLSpanElement | null>;
  pointers: React.RefObject<Map<number, Point>>;
  suppressGestureClick: React.RefObject<boolean>;
  deselectTimer: React.RefObject<number | null>;
  gesture: React.RefObject<{ type: "drag"; id: number; last: Point; start: Point; moved: boolean; hit: boolean; samples: { t: number; p: Point; }[]; } | { type: "pinch"; start: Camera; distance: number; mid: Point; } | null>;
  setDragging: React.Dispatch<React.SetStateAction<boolean>>;
  selectedRef: React.RefObject<string | null>;
  onSelectRef: React.RefObject<(id: string | null) => void>;
  motionFrame: React.RefObject<number | null>;
  flyTo: (target: Camera) => void;
}

export function useAtlasPointerGestures({
  containerRef, vpRef, cameraRef, stopMotion, commit, markMoving, zoomCentre, resetView, readoutRef,
  pointers, suppressGestureClick, deselectTimer, gesture, setDragging, selectedRef, onSelectRef,
  motionFrame, flyTo,
}: UseAtlasPointerGesturesOptions) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const view = vpRef.current;
      const cam = cameraRef.current;
      // A sideways swipe carries no zoom; left alone it would still flag the
      // map as moving and blink the labels off.
      if (!view || !cam || event.deltaY === 0) return;
      stopMotion();
      const unit = event.deltaMode === 1 ? 0.05 : event.deltaMode ? 1 : 0.002;
      const factor = Math.pow(2, -event.deltaY * unit * (event.ctrlKey ? 10 : 1));
      commit(zoomAround(cam, view, localPoint(event), factor));
      markMoving();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [commit, markMoving, stopMotion]);

  // + / − / 0 while the Atlas is open, unless the keys are going to a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key === "+" || event.key === "=") zoomCentre(1.6);
      else if (event.key === "-" || event.key === "_") zoomCentre(1 / 1.6);
      else if (event.key === "0") resetView();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resetView, zoomCentre]);

  function localPoint(event: { clientX: number; clientY: number }): Point {
    const el = containerRef.current!;
    const rect = el.getBoundingClientRect();
    // The SVG fills the padding box; clientLeft/Top stay correct if a border returns.
    return [event.clientX - rect.left - el.clientLeft, event.clientY - rect.top - el.clientTop];
  }

  const updateReadout = (p: Point | null) => {
    const el = readoutRef.current;
    const view = vpRef.current;
    const cam = cameraRef.current;
    if (!el) return;
    const ll = p && view && cam ? invertPoint(toPlane(cam, view, p)) : null;
    // Written straight to the node: a pointer readout re-rendering the whole
    // map on every mouse move would cost more than the map itself.
    el.textContent = ll ? formatLonLat(ll, 2) : "";
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointers.current.size === 0) suppressGestureClick.current = false;
    // Markers and badges handle their own clicks — and a press on one means an
    // open-map click just before it was not a request to deselect.
    const hit = Boolean((event.target as Element).closest("[data-atlas-hit]"));
    if (hit) {
      if (deselectTimer.current !== null) window.clearTimeout(deselectTimer.current);
      deselectTimer.current = null;
      // A mouse click belongs to the marker. A touch may become a pan/pinch;
      // leave its implicit capture on the marker until it actually moves.
      if (event.pointerType !== "touch") return;
    }
    if ((event.target as Element).closest(".atlas-controls")) return;
    stopMotion();
    const p = localPoint(event);
    pointers.current.set(event.pointerId, p);
    if (!hit) event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size === 2 && cameraRef.current) {
      // A zoom can regroup/unmount the marker that held implicit touch capture.
      // Once this is a pinch, both pointers belong to the stable map node.
      for (const id of pointers.current.keys()) event.currentTarget.setPointerCapture(id);
      const [a, b] = [...pointers.current.values()];
      gesture.current = {
        type: "pinch",
        start: cameraRef.current,
        distance: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])),
        mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      };
      setDragging(true);
      suppressGestureClick.current = true;
    } else if (pointers.current.size === 1) {
      gesture.current = { type: "drag", id: event.pointerId, last: p, start: p, moved: false, hit, samples: [{ t: event.timeStamp, p }] };
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const p = localPoint(event);
    updateReadout(p);
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, p);
    const view = vpRef.current;
    const cam = cameraRef.current;
    const g = gesture.current;
    if (!g || !view || !cam) return;

    if (g.type === "pinch") {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      const distance = Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
      const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const zoomed = zoomAround(g.start, view, g.mid, distance / g.distance);
      commit(panBy(zoomed, view, mid[0] - g.mid[0], mid[1] - g.mid[1]));
      markMoving();
      return;
    }

    if (g.id !== event.pointerId) return;
    if (!g.moved && Math.hypot(p[0] - g.start[0], p[1] - g.start[1]) < 3) return;
    if (!g.moved) {
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
      suppressGestureClick.current = true;
    }
    g.moved = true;
    commit(panBy(cam, view, p[0] - g.last[0], p[1] - g.last[1]));
    markMoving();
    g.last = p;
    g.samples.push({ t: event.timeStamp, p });
    if (g.samples.length > 5) g.samples.shift();
  };

  const endPointer = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointers.current.delete(event.pointerId)) return;
    const g = gesture.current;
    if (pointers.current.size > 0) {
      // Lifting one finger of a pinch ends it; the other does not start a drag.
      gesture.current = null;
      return;
    }
    gesture.current = null;
    setDragging(false);
    if (!g || g.type !== "drag") return;
    if (!g.moved) {
      if (g.hit) return; // Native touch click still selects the original marker/badge.
      // A click on open map clears the selection — after a beat, so the
      // first click of a double-click zoom does not.
      if (!cancelled) {
        if (deselectTimer.current !== null) window.clearTimeout(deselectTimer.current);
        const clickedWith = selectedRef.current;
        deselectTimer.current = window.setTimeout(() => {
          deselectTimer.current = null;
          // Something else was picked in the meantime (a marker, a rail row): keep it.
          if (selectedRef.current === clickedWith) onSelectRef.current(null);
        }, 260);
      }
      return;
    }
    // Let a flick glide to a stop — only a release still in motion, not one
    // that came after the pointer had come to rest.
    const first = g.samples[0];
    const last = g.samples[g.samples.length - 1];
    const dt = last.t - first.t;
    if (cancelled || dt <= 0 || dt > 120 || event.timeStamp - last.t > 80 || reduceMotion()) return;
    let vx = ((last.p[0] - first.p[0]) / dt) * 16;
    let vy = ((last.p[1] - first.p[1]) / dt) * 16;
    const glide = () => {
      vx *= 0.9;
      vy *= 0.9;
      const view = vpRef.current;
      const cam = cameraRef.current;
      if (!view || !cam || Math.hypot(vx, vy) < 0.3) {
        motionFrame.current = null;
        return;
      }
      commit(panBy(cam, view, vx, vy));
      markMoving();
      motionFrame.current = requestAnimationFrame(glide);
    };
    motionFrame.current = requestAnimationFrame(glide);
  };

  const onDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest("[data-atlas-hit], .atlas-controls")) return;
    if (deselectTimer.current !== null) {
      window.clearTimeout(deselectTimer.current);
      deselectTimer.current = null;
    }
    const view = vpRef.current;
    const cam = cameraRef.current;
    if (!view || !cam) return;
    flyTo(zoomAround(cam, view, localPoint(event), event.shiftKey ? 0.5 : 2));
  };

  return {
    updateReadout, onPointerDown, onPointerMove, endPointer, onDoubleClick,
  };
}
