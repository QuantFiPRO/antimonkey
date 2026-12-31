import type { PointerEvent, MouseEvent } from "react";
import { arrowPaths, dashArray, PRIMITIVES, type Geometry } from "../geometry/primitives";
import type { Drawing } from "../geometry/types";

export function PrimitiveView({ drawing: d, geometry: g, selected, preview, onPointerDown, onContextMenu, onDoubleClick }: {
  drawing: Drawing; geometry: Geometry; selected?: boolean; preview?: boolean;
  onPointerDown?: (event: PointerEvent<SVGGElement>) => void;
  onContextMenu?: (event: MouseEvent<SVGGElement>) => void;
  onDoubleClick?: () => void;
}) {
  const s = d.style, closed = PRIMITIVES[d.kind].closed;
  const textX = g.bounds.x + (s.align === "center" ? g.bounds.width / 2 : s.align === "right" ? g.bounds.width - s.padding : s.padding);
  return <g className={`annotation-object ${selected ? "is-selected" : ""} ${d.locked ? "is-locked" : ""}`} data-annotation-object={d.id} onPointerDown={onPointerDown} onContextMenu={onContextMenu} onDoubleClick={onDoubleClick} style={{ pointerEvents: preview ? "none" : undefined }}>
    {selected && <path d={g.path} fill="none" stroke="#e2e8f0" strokeOpacity="0.32" strokeWidth={s.width + 5} className="annotation-selection-glow"/>}
    <path className="annotation-painted" d={g.path} fill={closed && d.kind !== "spotlight" ? s.fill : "none"} fillOpacity={s.fillOpacity} stroke={s.color} strokeWidth={s.width} strokeOpacity={s.opacity} strokeDasharray={dashArray(d)} strokeLinecap="round" strokeLinejoin="round"/>
    {arrowPaths(d, g).map((path, i) => <path key={i} d={path} fill="none" stroke={s.color} strokeWidth={s.width} strokeOpacity={s.opacity} strokeLinecap="round" strokeLinejoin="round"/>)}
    {g.lines && <text x={textX} fill={s.textColor} opacity={s.opacity} fontSize={s.fontSize} fontWeight={s.bold ? 600 : 400} fontFamily="'Segoe UI', system-ui, sans-serif" textAnchor={s.align === "center" ? "middle" : s.align === "right" ? "end" : "start"} dominantBaseline="central">{g.lines.map((line, i) => <tspan key={i} x={textX} y={g.bounds.y + s.padding + g.lineHeight! * (i + 0.5)}>{line}</tspan>)}</text>}
    {!preview && <path className="annotation-hit" d={g.path} fill={closed ? "transparent" : "none"} stroke="transparent" strokeWidth="16" style={{ pointerEvents: closed ? "all" : "stroke" }}><title>{d.text || PRIMITIVES[d.kind].label}{d.locked ? " · locked" : " · drag to move"}</title></path>}
  </g>;
}
