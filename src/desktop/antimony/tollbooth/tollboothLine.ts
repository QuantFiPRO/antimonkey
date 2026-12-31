import type { EcosystemRecord, ProjectRecord } from "../../../shared/support/model/types";
import { LINE_NODES, LINE_ROUTES, type FlowStatus, type LineNodeSpec, type StageKey } from "./tollboothChain";

// ---- Rows -----------------------------------------------------------------------

export type ProjectRow = Pick<ProjectRecord, "id" | "project_name" | "location" | "phase" | "status" | "percent_complete" | "capacity_size" | "picture"> &
  Partial<Pick<ProjectRecord, "collectionId">>;

/** A uamy_offtake row with its relationships as a list and the score the bundled snapshot carries. */
export interface OfftakeRow extends Omit<EcosystemRecord, "Relationship"> {
  Relationship: string[];
  /** 0 or absent for downstream and trading partners. */
  Tollbooth_Score: number;
}

export function toOfftakeRow(record: EcosystemRecord & { Tollbooth_Score?: unknown }): OfftakeRow {
  const raw = record.Relationship;
  const relationships = Array.isArray(raw) ? raw : typeof raw === "string" && raw.trim() ? raw.split(",") : [];
  const score = Number(record.Tollbooth_Score);
  return {
    ...record,
    Relationship: relationships.map((value) => value.trim()).filter(Boolean),
    Tollbooth_Score: Number.isFinite(score) && score > 0 ? score : 0,
  };
}

// ---- Status -----------------------------------------------------------------------

const STATUS_RANK: Record<FlowStatus, number> = { live: 2, ramping: 1, planned: 0 };

export function phaseStatus(phase: string | undefined): FlowStatus {
  const p = (phase ?? "").toLowerCase();
  if (p === "operational") return "live";
  if (p === "ramping" || p === "expanding") return "ramping";
  return "planned";
}

export function weakerStatus(a: FlowStatus, b: FlowStatus): FlowStatus {
  return STATUS_RANK[a] <= STATUS_RANK[b] ? a : b;
}

/** Match a layout node to its project record: record id first, then name. */
export function projectFor(spec: Pick<LineNodeSpec, "project">, projects: readonly ProjectRow[]): ProjectRow | undefined {
  if (!spec.project) return undefined;
  const { id, name } = spec.project;
  return projects.find((p) => p.id === id) ?? projects.find((p) => (p.project_name ?? "").trim().toLowerCase() === name.toLowerCase());
}

export function nodeStatus(spec: LineNodeSpec, projects: readonly ProjectRow[]): FlowStatus {
  if (spec.status) return spec.status;
  return phaseStatus(projectFor(spec, projects)?.phase);
}

// ---- Layout -----------------------------------------------------------------------

export interface LineEdge {
  id: string;
  from: string;
  to: string;
}

/** Consecutive route pairs, first occurrence order, deduplicated. */
export function lineEdges(routes = LINE_ROUTES): LineEdge[] {
  const seen = new Set<string>();
  const edges: LineEdge[] = [];
  for (const route of routes) {
    for (let i = 1; i < route.path.length; i += 1) {
      const from = route.path[i - 1];
      const to = route.path[i];
      const id = `${from}>${to}`;
      if (seen.has(id)) continue;
      seen.add(id);
      edges.push({ id, from, to });
    }
  }
  return edges;
}

/** Every edge on a route through the node, so focusing a smelter lights its whole chain. */
export function chainEdges(nodeId: string | null, routes = LINE_ROUTES): Set<string> | null {
  if (!nodeId) return null;
  const ids = new Set<string>();
  for (const route of routes) {
    if (!route.path.includes(nodeId)) continue;
    for (let i = 1; i < route.path.length; i += 1) ids.add(`${route.path[i - 1]}>${route.path[i]}`);
  }
  return ids;
}

export interface NodeBox {
  id: string;
  stage: StageKey;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LineLayout {
  boxes: Map<string, NodeBox>;
  columns: { stage: StageKey; x: number; w: number }[];
  width: number;
  height: number;
}

export const LINE_HEADER_H = 28;
export const LINE_NODE_H = 62;
export const LINE_ROW_GAP = 86;
const STAGE_ORDER: readonly StageKey[] = ["feed", "concentrate", "smelt", "deliver"];

/** Four stage columns across the measured width, nodes on fractional slots. */
export function lineLayout(width: number, nodes: readonly LineNodeSpec[] = LINE_NODES): LineLayout {
  const minGutter = 52;
  const nodeW = Math.max(132, Math.min(192, Math.floor((width - minGutter * 3) / 4)));
  const gutter = Math.max(minGutter, (width - nodeW * 4) / 3);
  const columns = STAGE_ORDER.map((stage, index) => ({ stage, x: index * (nodeW + gutter), w: nodeW }));
  const boxes = new Map<string, NodeBox>();
  let maxSlot = 0;
  for (const node of nodes) {
    const column = columns[STAGE_ORDER.indexOf(node.stage)];
    maxSlot = Math.max(maxSlot, node.slot);
    boxes.set(node.id, { id: node.id, stage: node.stage, x: column.x, y: LINE_HEADER_H + node.slot * LINE_ROW_GAP, w: nodeW, h: LINE_NODE_H });
  }
  return { boxes, columns, width, height: LINE_HEADER_H + maxSlot * LINE_ROW_GAP + LINE_NODE_H + 6 };
}

function ends(from: NodeBox, to: NodeBox) {
  const x1 = from.x + from.w;
  const y1 = from.y + from.h / 2;
  const x2 = to.x;
  const y2 = to.y + to.h / 2;
  return { x1, y1, x2, y2, dx: (x2 - x1) / 2 };
}

/** Right edge of the source box to the left edge of the target, as one cubic. */
export function edgePath(from: NodeBox, to: NodeBox): string {
  const { x1, y1, x2, y2, dx } = ends(from, to);
  return `M${x1.toFixed(1)},${y1.toFixed(1)} C${(x1 + dx).toFixed(1)},${y1.toFixed(1)} ${(x2 - dx).toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

/** Nodes an edge's curve runs behind, other than its own two ends. */
export function edgeObstructions(layout: LineLayout, edge: LineEdge, samples = 48): string[] {
  const from = layout.boxes.get(edge.from);
  const to = layout.boxes.get(edge.to);
  if (!from || !to) return [];
  const { x1, y1, x2, y2, dx } = ends(from, to);
  const hits = new Set<string>();
  for (let i = 1; i < samples; i += 1) {
    const t = i / samples;
    const u = 1 - t;
    const x = u * u * u * x1 + 3 * u * u * t * (x1 + dx) + 3 * u * t * t * (x2 - dx) + t * t * t * x2;
    const y = u * u * u * y1 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y2;
    for (const box of layout.boxes.values()) {
      if (box.id === edge.from || box.id === edge.to) continue;
      if (x > box.x && x < box.x + box.w && y > box.y - 2 && y < box.y + box.h + 2) hits.add(box.id);
    }
  }
  return [...hits];
}

/** Approximate cubic length from its control polygon, enough to pace particles. */
export function edgeLength(from: NodeBox, to: NodeBox): number {
  const { x1, y1, x2, y2, dx } = ends(from, to);
  const chord = Math.hypot(x2 - x1, y2 - y1);
  const polygon = dx + Math.hypot(x2 - x1 - 2 * dx, y2 - y1) + dx;
  return (chord + polygon) / 2;
}

// ---- Curated status text -------------------------------------------------------------

/** The curated status leads with one plain paragraph; later blocks are dated source notes. */
export function firstParagraph(status: string): string {
  return (status ?? "").split(/\r?\n\s*\r?\n/)[0].trim();
}

export interface SourceLink {
  url: string;
  label: string;
}

export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function sourceLabel(url: string): string {
  const deck = /Investor-Presentation[^#\s]*(?:#page=(\d+))?/i.exec(url);
  if (deck) return deck[1] ? `Investor deck, p. ${deck[1]}` : "Investor deck";
  if (/EPR|operating/i.test(url)) return "Operating results";
  return hostLabel(url);
}

export function sourceLinks(status: string): SourceLink[] {
  const urls = (status ?? "").match(/https?:\/\/[^\s)\]]+/g) ?? [];
  const seen = new Set<string>();
  const links: SourceLink[] = [];
  for (const raw of urls) {
    const url = raw.replace(/[.,;]+$/, "");
    const label = sourceLabel(url);
    if (seen.has(label)) continue;
    seen.add(label);
    links.push({ url, label });
  }
  return links;
}
