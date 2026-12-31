import type { Anchor, Bounds, CoordinateFrame, Drawing, Pixel, Primitive } from "./types";

export interface Handle { id: string; point: Pixel; cursor: string }
export interface Geometry { path: string; bounds: Bounds; points: Pixel[]; lines?: string[]; lineHeight?: number }
interface PrimitiveDefinition {
  label: string;
  pointCount: number;
  closed: boolean;
  geometry(drawing: Drawing, frame: CoordinateFrame): Geometry;
  handles(drawing: Drawing, frame: CoordinateFrame): Handle[];
  resize(drawing: Drawing, handle: string, point: Pixel, frame: CoordinateFrame): Drawing;
}
const boxOf = (a: Pixel, b: Pixel): Bounds => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) });
const endpointHandles = (d: Drawing, f: CoordinateFrame): Handle[] => d.points.map((p, i) => ({ id: `${i}`, point: f.project(p), cursor: "move" }));
const resizeEndpoint = (d: Drawing, id: string, p: Pixel, f: CoordinateFrame): Drawing => ({ ...d, points: d.points.map((a, i) => i === +id ? f.unproject(p) : a) });
const baseGeometry = (d: Drawing, f: CoordinateFrame) => { const points = d.points.map(p => f.project(p)); return { points, bounds: boxOf(points[0], points[1] ?? points[0]) }; };
const boxHandles = (d: Drawing, f: CoordinateFrame): Handle[] => {
  const { bounds: b } = baseGeometry(d, f);
  return [
    { id: "nw", point: { x: b.x, y: b.y }, cursor: "nwse-resize" },
    { id: "ne", point: { x: b.x + b.width, y: b.y }, cursor: "nesw-resize" },
    { id: "se", point: { x: b.x + b.width, y: b.y + b.height }, cursor: "nwse-resize" },
    { id: "sw", point: { x: b.x, y: b.y + b.height }, cursor: "nesw-resize" },
    { id: "n", point: { x: b.x + b.width / 2, y: b.y }, cursor: "ns-resize" },
    { id: "e", point: { x: b.x + b.width, y: b.y + b.height / 2 }, cursor: "ew-resize" },
    { id: "s", point: { x: b.x + b.width / 2, y: b.y + b.height }, cursor: "ns-resize" },
    { id: "w", point: { x: b.x, y: b.y + b.height / 2 }, cursor: "ew-resize" },
  ];
};
const resizeBox = (d: Drawing, handle: string, p: Pixel, f: CoordinateFrame): Drawing => {
  const b = baseGeometry(d, f).bounds;
  const a = { x: b.x, y: b.y }, z = { x: b.x + b.width, y: b.y + b.height };
  if (handle.includes("w")) a.x = p.x;
  if (handle.includes("e")) z.x = p.x;
  if (handle.includes("n")) a.y = p.y;
  if (handle.includes("s")) z.y = p.y;
  return { ...d, points: [f.unproject(a), f.unproject(z)] };
};
export function ellipsePath(b: Bounds) {
  const rx = Math.max(0.01, b.width / 2), ry = Math.max(0.01, b.height / 2), cy = b.y + b.height / 2;
  return `M ${b.x} ${cy} a ${rx} ${ry} 0 1 0 ${b.width} 0 a ${rx} ${ry} 0 1 0 ${-b.width} 0 Z`;
}
function rectanglePath(b: Bounds, radius = 0) {
  const r = Math.min(radius, b.width / 2, b.height / 2), x = b.x, y = b.y, w = b.width, h = b.height;
  return `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r} Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h - r} V ${y + r} Q ${x} ${y} ${x + r} ${y} Z`;
}
let measureContext: CanvasRenderingContext2D | null = null;
const textCache = new Map<string, { width: number; lines: string[] }>();
function textMetrics(d: Drawing) {
  const key = `${d.style.fontSize}:${d.style.bold}:${d.text}`;
  const cached = textCache.get(key); if (cached) return cached;
  if (!measureContext && typeof document !== "undefined") measureContext = document.createElement("canvas").getContext("2d");
  if (measureContext) measureContext.font = `${d.style.bold ? 600 : 400} ${d.style.fontSize}px 'Segoe UI', system-ui, sans-serif`;
  const lines = (d.text || "Text").split("\n");
  const width = Math.max(12, ...lines.map(line => measureContext?.measureText(line).width ?? line.length * d.style.fontSize * 0.6));
  const result = { width, lines };
  if (textCache.size > 500) textCache.clear();
  textCache.set(key, result); return result;
}
const ellipse: PrimitiveDefinition = {
  label: "Ellipse", pointCount: 2, closed: true,
  geometry(d, f) { const g = baseGeometry(d, f); return { ...g, path: ellipsePath(g.bounds) }; },
  handles: boxHandles, resize: resizeBox,
};
/** The interaction and rendering layers only depend on this primitive contract. */
export const PRIMITIVES: Record<Primitive, PrimitiveDefinition> = {
  line: { label: "Line", pointCount: 2, closed: false,
    geometry(d, f) { const g = baseGeometry(d, f), [a, b] = g.points; return { ...g, path: `M ${a.x} ${a.y} L ${b.x} ${b.y}` }; },
    handles: endpointHandles, resize: resizeEndpoint },
  curve: { label: "Curve", pointCount: 2, closed: false,
    geometry(d, f) { const g = baseGeometry(d, f), [a, b, c] = g.points; return { ...g, path: `M ${a.x} ${a.y} Q ${c.x} ${c.y} ${b.x} ${b.y}` }; },
    handles: endpointHandles, resize: resizeEndpoint },
  rectangle: { label: "Rectangle", pointCount: 2, closed: true,
    geometry(d, f) { const g = baseGeometry(d, f); return { ...g, path: rectanglePath(g.bounds) }; },
    handles: boxHandles, resize: resizeBox },
  ellipse,
  spotlight: { ...ellipse, label: "Spotlight" },
  horizontal: { label: "Price line", pointCount: 1, closed: false,
    geometry(d, f) { const p = f.project(d.points[0]), a = { x: f.plot.x, y: p.y }, b = { x: f.plot.x + f.plot.width, y: p.y }; return { points: [a, b], bounds: boxOf(a, b), path: `M ${a.x} ${a.y} H ${b.x}` }; },
    handles: endpointHandles, resize: resizeEndpoint },
  text: { label: "Text", pointCount: 1, closed: true,
    geometry(d, f) {
      const p = f.project(d.points[0]), m = textMetrics(d), lineHeight = d.style.fontSize * 1.4;
      const bounds = { x: p.x, y: p.y, width: m.width + d.style.padding * 2, height: m.lines.length * lineHeight + d.style.padding * 2 };
      return { path: rectanglePath(bounds, d.style.radius), bounds, points: [p], lines: m.lines, lineHeight };
    }, handles: () => [], resize: resizeEndpoint },
};
export function completePoints(kind: Primitive, a: Anchor, b: Anchor, frame: CoordinateFrame): Anchor[] {
  if (PRIMITIVES[kind].pointCount === 1) return [a];
  if (kind !== "curve") return [a, b];
  const pa = frame.project(a), pb = frame.project(b);
  return [a, b, frame.unproject({ x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 })];
}
/** Translate in projected space, then persist every point through the inverse.
 * This preserves a curve/box's visual geometry even across weekends and log Y. */
export function translateDrawing(drawing: Drawing, dx: number, dy: number, frame: CoordinateFrame): Drawing {
  return { ...drawing, points: drawing.points.map(point => { const p = frame.project(point); return frame.unproject({ x: p.x + dx, y: p.y + dy }); }) };
}
export function dashArray(d: Drawing): string | undefined {
  return d.style.dash === "dashed" ? `${d.style.width * 4 + 2} ${d.style.width * 2 + 2}` : d.style.dash === "dotted" ? `1 ${d.style.width * 2 + 3}` : undefined;
}
export function arrowPaths(d: Drawing, g: Geometry): string[] {
  if (PRIMITIVES[d.kind].closed || d.kind === "horizontal") return [];
  const [a, b, control] = g.points, size = 7 + d.style.width * 2;
  const arrow = (end: Pixel, from: Pixel) => {
    const angle = Math.atan2(end.y - from.y, end.x - from.x), wing = 0.45;
    return `M ${end.x - Math.cos(angle - wing) * size} ${end.y - Math.sin(angle - wing) * size} L ${end.x} ${end.y} L ${end.x - Math.cos(angle + wing) * size} ${end.y - Math.sin(angle + wing) * size}`;
  };
  return [...(d.style.arrows === "start" || d.style.arrows === "both" ? [arrow(a, control ?? b)] : []), ...(d.style.arrows === "end" || d.style.arrows === "both" ? [arrow(b, control ?? a)] : [])];
}
