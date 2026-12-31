import { useEffect } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { WheelMotion } from "./ProjectWheel";
import { projectWheelSnap, projectWheelStopOf } from "../../../../../utils/features/editorial/projects/projectWheel";

interface ProjectWheelTouchOptions {
  stageRef: RefObject<HTMLDivElement | null>;
  frozen: boolean;
  count: number;
  target: RefObject<WheelMotion>;
  current: RefObject<WheelMotion>;
  frame: RefObject<number>;
  wheelTimer: RefObject<number | undefined>;
  wheelStart: RefObject<number | null>;
  suppressClick: RefObject<boolean>;
  setDragging: Dispatch<SetStateAction<boolean>>;
  moveToStop: (position: number) => void;
  publish: (next: WheelMotion) => void;
  animate: () => void;
}

interface TouchGesture {
  id: number; startX: number; startY: number; startMotion: WheelMotion;
  startStop: number; stop: number; axis: "x" | "y" | null; moved: boolean;
}

/**
 * Vertical swipes turn the wheel on phones. Touch is read from touch events,
 * not pointer events, so the swipe can be claimed on its first move: iOS
 * Safari otherwise hands it to the page scroller and cancels the drag.
 */
export function useProjectWheelTouch({
  stageRef, frozen, count, target, current, frame, wheelTimer, wheelStart,
  suppressClick, setDragging, moveToStop, publish, animate,
}: ProjectWheelTouchOptions) {
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || frozen) return;
    let gesture: TouchGesture | null = null;
    const find = (list: TouchList) => Array.from(list).find((touch) => touch.identifier === gesture?.id);

    const end = (cancelled: boolean) => {
      const done = gesture;
      gesture = null;
      if (!done) return;
      suppressClick.current = done.moved;
      setDragging(false);
      if (!done.moved) return;
      if (cancelled) target.current = done.startMotion;
      else moveToStop(projectWheelSnap(done.stop, done.startStop));
      animate();
    };

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { end(true); return; }
      const touch = event.touches[0];
      suppressClick.current = false;
      const startStop = projectWheelStopOf(target.current, count);
      gesture = { id: touch.identifier, startX: touch.clientX, startY: touch.clientY, startMotion: { ...current.current }, startStop, stop: startStop, axis: null, moved: false };
    };

    const onMove = (event: TouchEvent) => {
      const touch = gesture && find(event.changedTouches);
      if (!gesture || !touch) return;
      const dx = touch.clientX - gesture.startX;
      const delta = gesture.startY - touch.clientY;
      if (!gesture.axis) {
        if (!dx && !delta) return;
        gesture.axis = Math.abs(delta) >= Math.abs(dx) ? "y" : "x";
      }
      if (gesture.axis === "x") return;
      if (event.cancelable) event.preventDefault();
      if (!gesture.moved && Math.abs(delta) < 8) return;
      gesture.moved = true;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.clearTimeout(wheelTimer.current);
      wheelStart.current = null;
      setDragging(true);
      gesture.stop = gesture.startStop + delta / Math.max(180, stage.clientHeight * 0.42);
      moveToStop(gesture.stop);
      publish({ ...target.current });
    };

    const onEnd = (event: TouchEvent) => { if (gesture && find(event.changedTouches)) end(false); };
    const onCancel = (event: TouchEvent) => { if (gesture && find(event.changedTouches)) end(true); };

    stage.addEventListener("touchstart", onStart, { passive: true });
    stage.addEventListener("touchmove", onMove, { passive: false });
    stage.addEventListener("touchend", onEnd);
    stage.addEventListener("touchcancel", onCancel);
    return () => {
      stage.removeEventListener("touchstart", onStart);
      stage.removeEventListener("touchmove", onMove);
      stage.removeEventListener("touchend", onEnd);
      stage.removeEventListener("touchcancel", onCancel);
      end(true);
    };
  }, [stageRef, frozen, count, target, current, frame, wheelTimer, wheelStart, suppressClick, setDragging, moveToStop, publish, animate]);
}
