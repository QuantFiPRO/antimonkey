import { renderProjectWheel } from "./ProjectWheelView";
import { useProjectWheelTouch } from "./useProjectWheelTouch";
import { useCallback,useEffect,useId,useRef,useState } from "react";
import type { PointerEvent,ReactNode } from "react";
import type { ProjectRecord } from "../../../../../support/model/types";
import { projectWheelCounter,projectWheelDelta,projectWheelDistance,projectWheelEase,projectWheelIndex,projectWheelLayout,projectWheelSnap,projectWheelStop,projectWheelStopOf } from "../../../../../utils/features/editorial/projects/projectWheel";

interface ProjectWheelProps {
  projects: ProjectRecord[];
  pictureUrl: (project: ProjectRecord) => string | null;
  renderDetails: (project: ProjectRecord) => ReactNode;
  frozen: boolean;
  exportControl: ReactNode;
}

export interface WheelMotion { open: number; rotation: number }

export function ProjectWheel({ projects, pictureUrl, renderDetails, frozen, exportControl }: ProjectWheelProps) {
  const count = projects.length;
  const id = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const current = useRef<WheelMotion>({ open: 0, rotation: 0 });
  const target = useRef<WheelMotion>({ open: 0, rotation: 0 });
  const [motion, setMotion] = useState(current.current);
  const frame = useRef(0);
  const [reduced, setReduced] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ pointerId: number; startY: number; startMotion: WheelMotion; startStop: number; stop: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const wheelTimer = useRef<number | undefined>(undefined);
  const wheelStart = useRef<number | null>(null);
  const wheelPosition = useRef(0);

  const publish = useCallback((next: WheelMotion) => {
    current.current = next;
    setMotion(next);
  }, []);

  const animate = useCallback(() => {
    if (frozen || reduced) {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      publish({ ...target.current });
      return;
    }
    if (frame.current) return;
    let previous = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min(64, now - previous);
      previous = now;
      const next = {
        open: projectWheelEase(current.current.open, target.current.open, elapsed, 145),
        rotation: projectWheelEase(current.current.rotation, target.current.rotation, elapsed),
      };
      publish(next);
      frame.current = next.open === target.current.open && next.rotation === target.current.rotation ? 0 : requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [frozen, reduced, publish]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setReduced(preference.matches);
    read();
    preference.addEventListener("change", read);
    return () => preference.removeEventListener("change", read);
  }, []);

  useEffect(() => {
    animate();
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [animate]);

  const cancelWheel = () => {
    window.clearTimeout(wheelTimer.current);
    wheelStart.current = null;
  };

  const moveToStop = useCallback((position: number) => {
    const next = projectWheelStop(position, count);
    target.current = { ...next, rotation: target.current.rotation + projectWheelDistance(next.rotation, target.current.rotation, count) };
  }, [count]);

  const selectProject = (index: number) => {
    cancelWheel();
    moveToStop(index + 1);
    animate();
  };

  const step = (direction: number) => {
    cancelWheel();
    moveToStop(projectWheelStopOf(target.current, count) + direction);
    animate();
  };

  const overview = () => {
    cancelWheel();
    moveToStop(0);
    animate();
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const resize = () => setSize({ width: stage.clientWidth, height: stage.clientHeight });
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || frozen) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const delta = projectWheelDelta(event.deltaY, event.deltaMode, stage.clientHeight);
      if (!delta || drag.current?.moved) return;
      event.preventDefault();
      window.clearTimeout(wheelTimer.current);
      if (wheelStart.current === null) {
        wheelStart.current = projectWheelStopOf(target.current, count);
        wheelPosition.current = wheelStart.current;
      }
      wheelPosition.current -= delta / Math.max(540, stage.clientHeight * 0.85);
      moveToStop(wheelPosition.current);
      animate();
      wheelTimer.current = window.setTimeout(() => {
        if (wheelStart.current === null) return;
        moveToStop(projectWheelSnap(wheelPosition.current, wheelStart.current));
        wheelStart.current = null;
        animate();
      }, 160);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      stage.removeEventListener("wheel", onWheel);
      window.clearTimeout(wheelTimer.current);
      wheelStart.current = null;
    };
  }, [frozen, animate, count, moveToStop]);

  useProjectWheelTouch({ stageRef, frozen, count, target, current, frame, wheelTimer, wheelStart, suppressClick, setDragging, moveToStop, publish, animate });

  useEffect(() => {
    const cancel = () => {
      window.clearTimeout(wheelTimer.current);
      wheelStart.current = null;
      drag.current = null;
      setDragging(false);
      moveToStop(projectWheelStopOf(target.current, count));
      animate();
    };
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [animate, count, moveToStop]);

  useEffect(() => {
    if (!frozen) return;
    moveToStop(projectWheelStopOf(target.current, count));
    animate();
  }, [frozen, animate, count, moveToStop]);

  const finishDrag = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const gesture = drag.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    drag.current = null;
    suppressClick.current = gesture.moved;
    setDragging(false);
    if (gesture.moved) {
      if (cancelled) target.current = gesture.startMotion;
      else moveToStop(projectWheelSnap(gesture.stop, gesture.startStop));
      animate();
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const active = projectWheelIndex(motion.rotation, count);
  const expanded = motion.open >= 0.5;
  const layout = projectWheelLayout(size.width, size.height, count);
  const selected = projects[active];
  const counter = projectWheelCounter(expanded, active, count);
  if (!selected) return null;

  return renderProjectWheel({
    expanded, dragging, frozen, id, renderDetails, selected, stageRef, layout, step, overview,
    selectProject, count, suppressClick, target, drag, current, frame, wheelTimer, wheelStart,
    setDragging, size, moveToStop, publish, finishDrag, motion, projects, active, pictureUrl, counter,
    exportControl,
  });
}
