import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode, type PointerEvent as ReactPointerEvent, type MouseEvent } from "react";
import { AnnotationController } from "../tools/controller";
import { constrainPoint, inside } from "../geometry/coordinates";
import { completePoints, PRIMITIVES } from "../geometry/primitives";
import { PrimitiveView } from "./PrimitiveView";
import { TextEditor } from "./TextEditor";
import { AnnotationContextMenu } from "./controls/ContextMenu";
import { annotationKey, transformDrawing } from "../tools/interaction";
import { selectedDrawing, type Anchor, type CoordinateFrame, type Drawing, type Pixel } from "../geometry/types";

interface Drag { original: Drawing; next: Drawing; clientStart: Pixel; startAnchor: Anchor; handle: string | null; pointerId: number; moved: boolean }
interface Scene { pointer: Pixel | null; draft: Drawing | null; transformed: Drawing | null; first: Anchor | null }
const emptyScene = (): Scene => ({ pointer: null, draft: null, transformed: null, first: null });

/** Only this layer subscribes to chart frames and pointer previews. The price
 * canvas and the application never rerender because a drawing is moving. */
export function AnnotationSurface({ controller, coordinateKey, children }: { controller: AnnotationController; coordinateKey: string; children: ReactNode }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const root = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null), tap = useRef<{ start: Pixel; id: number } | null>(null);
  const sceneRef = useRef<Scene>(emptyScene()), [scene, setScene] = useState<Scene>(emptyScene);
  const [frame, setFrame] = useState(controller.coordinates.current);
  const [context, setContext] = useState<Pixel | null>(null);
  const raf = useRef(0), id = useId().replace(/:/g, ""), clipId = `${id}-clip`, maskId = `${id}-mask`;
  const schedule = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(() => {
      raf.current = 0; setScene({ ...sceneRef.current }); setFrame(controller.coordinates.current);
    });
  }, [controller]);
  const focusChart = useCallback(() => root.current?.focus({ preventScroll: true }), []);
  const cancelGesture = useCallback(() => {
    const hadGesture = !!drag.current || !!sceneRef.current.first || !!tap.current;
    const pointerId = drag.current?.pointerId ?? tap.current?.id;
    drag.current = null; tap.current = null; sceneRef.current = emptyScene();
    if (pointerId != null && svg.current?.hasPointerCapture(pointerId)) svg.current.releasePointerCapture(pointerId);
    schedule(); return hadGesture;
  }, [schedule]);
  useEffect(() => {
    const unsubscribe = controller.coordinates.subscribe(schedule);
    schedule(); return () => { unsubscribe(); cancelAnimationFrame(raf.current); raf.current = 0; };
  }, [controller, schedule]);
  useEffect(() => { cancelGesture(); setContext(null); }, [state.tool, state.editor?.drawing.id, coordinateKey, cancelGesture]);
  useEffect(() => { cancelGesture(); }, [state.document, cancelGesture]);
  useEffect(() => {
    const blur = () => cancelGesture();
    window.addEventListener("blur", blur); return () => window.removeEventListener("blur", blur);
  }, [cancelGesture]);
  const pixel = (e: { clientX: number; clientY: number }): Pixel => {
    const rect = root.current!.getBoundingClientRect(); return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const bounded = (point: Pixel, f: CoordinateFrame) => ({ x: Math.max(f.plot.x, Math.min(f.plot.x + f.plot.width, point.x)), y: Math.max(f.plot.y, Math.min(f.plot.y + f.plot.height, point.y)) });
  const placementPoint = (point: Pixel, shift: boolean, f: CoordinateFrame) => {
    const first = sceneRef.current.first;
    const kind = controller.getSnapshot().tool;
    return first && shift ? constrainPoint(f.project(first), point, kind === "rectangle" || kind === "ellipse" || kind === "spotlight") : point;
  };
  const previewAt = (point: Pixel, shift: boolean, f: CoordinateFrame, touch: boolean) => {
    const tool = controller.getSnapshot().tool;
    if (!tool) return;
    const p = placementPoint(bounded(point, f), shift, f), a = sceneRef.current.first;
    const draft = a ? {
      ...(sceneRef.current.draft ?? controller.create(tool, completePoints(tool, a, f.unproject(p), f))),
      points: completePoints(tool, a, f.unproject(p), f),
      style: controller.getSnapshot().defaults,
    } : null;
    sceneRef.current = { ...sceneRef.current, pointer: touch ? null : p,
      draft };
    schedule();
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const f = controller.coordinates.current; if (!f) return;
    const p = pixel(e), current = drag.current;
    if (current && e.pointerId === current.pointerId) {
      e.preventDefault(); e.stopPropagation();
      const dx = e.clientX - current.clientStart.x, dy = e.clientY - current.clientStart.y;
      if (!current.moved && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 5 : 2)) return;
      current.moved = true;
      current.next = transformDrawing(current.original, current.startAnchor, p, current.handle, f, e.shiftKey);
      sceneRef.current = { ...sceneRef.current, transformed: current.next }; schedule();
    } else if (state.tool && inside(p, f.plot)) previewAt(p, e.shiftKey, f, e.pointerType === "touch");
    else if (sceneRef.current.pointer) { sceneRef.current = { ...sceneRef.current, pointer: null }; schedule(); }
  };
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !e.isPrimary || drag.current || tap.current) return;
    const f = controller.coordinates.current; if (!f) return;
    const p = pixel(e); if (!inside(p, f.plot)) return;
    const target = e.target as Element;
    const objectId = target.closest("[data-annotation-object]")?.getAttribute("data-annotation-object");
    const handle = target.closest("[data-annotation-handle]")?.getAttribute("data-annotation-handle") ?? null;
    if (state.tool) {
      e.preventDefault(); e.stopPropagation(); focusChart();
      tap.current = { start: { x: e.clientX, y: e.clientY }, id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId);
      previewAt(p, e.shiftKey, f, e.pointerType === "touch"); return;
    }
    const object = objectId ? state.document.objects.find(o => o.id === objectId) : handle != null ? selectedDrawing(state) : null;
    if (!object) return;
    e.preventDefault(); e.stopPropagation(); focusChart(); setContext(null); controller.select(object.id);
    if (object.locked) return;
    drag.current = { original: object, next: object, clientStart: { x: e.clientX, y: e.clientY }, startAnchor: f.unproject(p), handle, pointerId: e.pointerId, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const current = drag.current;
    if (current && current.pointerId === e.pointerId) {
      onPointerMove(e);
      drag.current = null;
      if (current.moved) controller.replace(current.next);
      sceneRef.current = { ...sceneRef.current, transformed: null }; schedule();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    const down = tap.current, f = controller.coordinates.current;
    if (!down || down.id !== e.pointerId || !f) return;
    tap.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const p = pixel(e), tool = controller.getSnapshot().tool;
    if (!tool || Math.hypot(e.clientX - down.start.x, e.clientY - down.start.y) > 12 || !inside(p, f.plot)) return;
    const anchor = f.unproject(placementPoint(p, e.shiftKey, f));
    if (tool === "text") { controller.editText(controller.create("text", [anchor]), true); return; }
    if (PRIMITIVES[tool].pointCount === 1) { controller.add(controller.create(tool, [anchor])); return; }
    const first = sceneRef.current.first;
    if (!first) { sceneRef.current = { ...sceneRef.current, first: anchor, draft: controller.create(tool, completePoints(tool, anchor, anchor, f)) }; schedule(); }
    else {
      const a = f.project(first), b = f.project(anchor);
      if (Math.hypot(a.x - b.x, a.y - b.y) < 3) return;
      controller.add(controller.create(tool, completePoints(tool, first, anchor, f)));
      sceneRef.current = emptyScene(); schedule();
    }
  };
  const onContextMenu = (e: MouseEvent<SVGSVGElement>) => {
    const objectId = (e.target as Element).closest("[data-annotation-object]")?.getAttribute("data-annotation-object");
    if (state.tool) { e.preventDefault(); cancelGesture(); controller.cancel(); return; }
    if (!objectId) return;
    e.preventDefault(); e.stopPropagation(); cancelGesture(); controller.select(objectId); setContext({ x: e.clientX, y: e.clientY });
  };
  const objects = [] as typeof state.document.objects;
  for (const object of state.document.objects) {
    if (object.id !== state.editor?.drawing.id) objects.push(scene.transformed?.id === object.id ? scene.transformed : object);
  }
  const rendered = scene.draft && state.tool ? [...objects, scene.draft] : objects;
  const selected = objects.find(o => o.id === state.selectedId);
  const spotlight = rendered.filter(o => o.kind === "spotlight");
  const handles = selected && !selected.locked && !state.tool && frame ? PRIMITIVES[selected.kind].handles(selected, frame) : [];
  return <div ref={root} className={`chart-wrap chart-wrap-price annotation-surface ${state.tool ? "is-placing" : ""} ${scene.transformed ? "is-transforming" : ""}`} tabIndex={0} role="region" aria-label={`Interactive ${controller.symbol} price chart and drawings`} onPointerMove={onPointerMove} onPointerLeave={() => {
    if (!drag.current && !tap.current) { sceneRef.current = { ...sceneRef.current, pointer: null }; schedule(); }
  }} onKeyDown={e => annotationKey(controller, e, cancelGesture)} onPointerDownCapture={e => {
    if (e.button !== 0 || state.tool || (e.target as Element).closest("[data-annotation-object], [data-annotation-handle], [data-annotation-editor]")) return;
    if (state.editor) controller.finishText();
    if (state.selectedId) controller.select(null);
    focusChart();
  }}>
    {children}
    {frame && <svg ref={svg} className="annotation-layer" width={frame.width} height={frame.height} viewBox={`0 0 ${frame.width} ${frame.height}`} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => cancelGesture()} onLostPointerCapture={() => { if (drag.current || tap.current) cancelGesture(); }} onContextMenu={onContextMenu}>
      <defs><clipPath id={clipId}><rect {...frame.plot}/></clipPath><mask id={maskId} maskUnits="userSpaceOnUse" x={frame.plot.x} y={frame.plot.y} width={frame.plot.width} height={frame.plot.height} style={{ maskType: "luminance" }}><rect {...frame.plot} fill="white"/>{spotlight.map(o => <path key={o.id} d={PRIMITIVES.spotlight.geometry(o, frame).path} fill="black"/>)}</mask></defs>
      <g clipPath={`url(#${clipId})`}>
        {spotlight.length > 0 && <rect {...frame.plot} fill={state.document.spotlight.color} opacity={state.document.spotlight.opacity} mask={`url(#${maskId})`}/>}
        {rendered.map(o => <PrimitiveView key={o.id} drawing={o} geometry={PRIMITIVES[o.kind].geometry(o, frame)} selected={o.id === state.selectedId && !state.tool} preview={o === scene.draft} onDoubleClick={() => { if (o.kind === "text" && !state.tool) controller.editText(o); }}/>) }
        {selected?.kind === "curve" && !selected.locked && !state.tool && <path className="annotation-control-guide" d={`M ${frame.project(selected.points[0]).x} ${frame.project(selected.points[0]).y} L ${frame.project(selected.points[2]).x} ${frame.project(selected.points[2]).y} L ${frame.project(selected.points[1]).x} ${frame.project(selected.points[1]).y}`}/>}
        {handles.map(h => <g key={h.id} data-annotation-handle={h.id} style={{ cursor: h.cursor }} className="annotation-handle"><circle cx={h.point.x} cy={h.point.y} r="14" fill="transparent" className="annotation-handle-hit"/><rect x={h.point.x - 3.5} y={h.point.y - 3.5} width="7" height="7" fill={selected?.kind === "curve" && h.id === "2" ? "#22d3ee" : "#e2e8f0"} stroke="#0b1220" strokeWidth="1.5"/></g>)}
        {state.tool && <rect {...frame.plot} fill="transparent" className="annotation-placement-hit"/>}
        {scene.first && state.tool && <circle cx={frame.project(scene.first).x} cy={frame.project(scene.first).y} r="4" fill="#e2e8f0" stroke="#0b1220"/>}
        {scene.pointer && state.tool && <g className="annotation-crosshair"><path d={`M ${scene.pointer.x} ${frame.plot.y} V ${frame.plot.y + frame.plot.height} M ${frame.plot.x} ${scene.pointer.y} H ${frame.plot.x + frame.plot.width}`}/><circle cx={scene.pointer.x} cy={scene.pointer.y} r="3"/></g>}
      </g>
    </svg>}
    {state.editor && frame && <TextEditor controller={controller} edit={state.editor} frame={frame} returnFocus={focusChart}/>}
    {context && <AnnotationContextMenu controller={controller} point={context} close={() => { setContext(null); focusChart(); }}/>} 
    <span className="annotation-screen-reader" role="status" aria-live="polite">{scene.first && state.tool ? "First point set; choose the endpoint." : state.editor ? "Editing annotation text" : selected ? `${PRIMITIVES[selected.kind].label} selected${selected.locked ? ", locked" : ""}` : ""}</span>
  </div>;
}
