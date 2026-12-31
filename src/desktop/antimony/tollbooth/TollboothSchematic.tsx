import { Fragment, useId, useMemo } from "react";
import { useReducedMotion } from "motion/react";
import { LINE_NODES, LINE_ROUTES, STAGES, type FlowStatus, type LineNodeSpec } from "./tollboothChain";
import { LINE_HEADER_H, edgeLength, edgePath, lineEdges, lineLayout, projectFor, weakerStatus, type ProjectRow } from "./tollboothLine";
import { titleCase } from "./tollboothMarket";
import { FlowSwatch, STATUS_NAME } from "./tollboothUi";

const EDGES = lineEdges();
export const NODE_BY_ID = new Map(LINE_NODES.map((node) => [node.id, node]));
export const STAGE_LABEL = new Map(STAGES.map((stage) => [stage.key, stage.label]));

function statusLabel(node: LineNodeSpec, project: ProjectRow | undefined): string {
  return node.statusLabel ?? titleCase(project?.phase ?? "Planned");
}

function progressFor(node: LineNodeSpec, project: ProjectRow | undefined): number | null {
  if (node.meter) return Math.min(1, node.meter.value / node.meter.of);
  if (project && Number.isFinite(project.percent_complete)) return Math.min(1, Math.max(0, project.percent_complete / 100));
  return null;
}

interface SchematicProps {
  width: number;
  statusById: Map<string, FlowStatus>;
  projects: readonly ProjectRow[];
  litEdges: Set<string> | null;
  litNodes: Set<string> | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

/** Four stage columns; live routes carry particles, ramping routes march, planned routes are dotted. */
export function Schematic({ width, statusById, projects, litEdges, litNodes, selectedId, onSelect, onHover }: SchematicProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const reduced = useReducedMotion() ?? false;
  const layout = useMemo(() => lineLayout(width), [width]);

  return (
    <div className="tb-schematic" style={{ height: layout.height }}>
      {layout.columns.map((column, index) => (
        <div key={column.stage} className="tb-stage" style={{ left: column.x, width: column.w }}>
          <span>0{index + 1}</span>{STAGE_LABEL.get(column.stage)}
        </div>
      ))}

      <svg className="tb-edges" width={width} height={layout.height} aria-hidden="true">
        {layout.columns.map((column) => (
          <line key={column.stage} className="tb-spine" x1={column.x + column.w / 2} x2={column.x + column.w / 2} y1={LINE_HEADER_H - 8} y2={layout.height} />
        ))}
        {EDGES.map((edge) => {
          const from = layout.boxes.get(edge.from);
          const to = layout.boxes.get(edge.to);
          if (!from || !to) return null;
          const status = weakerStatus(statusById.get(edge.from) ?? "planned", statusById.get(edge.to) ?? "planned");
          const d = edgePath(from, to);
          const pathId = `${uid}-${edge.from}-${edge.to}`;
          const length = edgeLength(from, to);
          const duration = Math.max(1.8, length / (status === "live" ? 62 : 28));
          const particles = reduced || status === "planned" ? 0 : status === "live" ? Math.max(2, Math.round(length / 115)) : 1;
          return (
            <g key={edge.id} className={`tb-edge is-${status}${litEdges && !litEdges.has(edge.id) ? " is-dim" : ""}`}>
              {status === "live" && <path className="tb-edge-glow" d={d} />}
              <path id={pathId} className="tb-edge-line" d={d}>
                {status === "ramping" && !reduced && <animate attributeName="stroke-dashoffset" from="0" to="-18" dur="1.6s" repeatCount="indefinite" />}
              </path>
              {particles > 0 && (
                <g className="tb-particles">
                  {Array.from({ length: particles }, (_, i) => (
                    <circle key={i} r={status === "live" ? 2.1 : 1.7}>
                      <animateMotion dur={`${duration.toFixed(2)}s`} begin={`${(-(duration * i) / particles).toFixed(2)}s`} repeatCount="indefinite">
                        <mpath href={`#${pathId}`} />
                      </animateMotion>
                    </circle>
                  ))}
                </g>
              )}
            </g>
          );
        })}
      </svg>

      {LINE_NODES.map((node, index) => {
        const box = layout.boxes.get(node.id);
        if (!box) return null;
        const project = projectFor(node, projects);
        const status = statusById.get(node.id) ?? "planned";
        const progress = progressFor(node, project);
        const dim = litNodes !== null && !litNodes.has(node.id);
        return (
          <button key={node.id} type="button" aria-pressed={node.id === selectedId}
            className={`tb-node is-${status}${node.id === selectedId ? " is-selected" : ""}${dim ? " is-dim" : ""}`}
            style={{ left: box.x, top: box.y, width: box.w, height: box.h, animationDelay: `${index * 35}ms` }}
            onClick={() => onSelect(node.id)} onPointerEnter={() => onHover(node.id)} onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(node.id)} onBlur={() => onHover(null)}>
            <b className="tb-node-title">{node.title}</b>
            <span className="tb-node-top">
              <span className="tb-node-place">{node.place}</span>
              <i>{statusLabel(node, project)}</i>
            </span>
            <span className="tb-node-headline">{node.headline}</span>
            {progress !== null && <span className="tb-node-meter" aria-hidden="true"><span style={{ width: `${(progress * 100).toFixed(1)}%` }} /></span>}
          </button>
        );
      })}
    </div>
  );
}

/** Narrow windows: each declared route as one strip of stations. */
export function RouteStrips({ statusById, selectedId, onSelect }: { statusById: Map<string, FlowStatus>; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <div className="tb-strips">
      {LINE_ROUTES.map((route) => {
        const routeStatus = route.path.map((id) => statusById.get(id) ?? "planned").reduce(weakerStatus);
        return (
          <div key={route.id} className="tb-strip">
            <div className="tb-strip-head">
              <span>{route.label}</span>
              <span className="tb-strip-status"><FlowSwatch status={routeStatus} />{STATUS_NAME[routeStatus]}</span>
            </div>
            <div className="tb-strip-row">
              {route.path.map((id, index) => {
                const node = NODE_BY_ID.get(id);
                if (!node) return null;
                const status = statusById.get(id) ?? "planned";
                const edgeStatus = index > 0 ? weakerStatus(statusById.get(route.path[index - 1]) ?? "planned", status) : status;
                return (
                  <Fragment key={id}>
                    {index > 0 && <span aria-hidden="true" className={`tb-strip-link is-${edgeStatus}`} />}
                    <button type="button" className={`tb-station is-${status}${selectedId === id ? " is-selected" : ""}`} aria-pressed={selectedId === id} onClick={() => onSelect(id)}>
                      <span className="tb-station-dot" />
                      <span className="tb-station-name">{node.title}</span>
                    </button>
                  </Fragment>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
