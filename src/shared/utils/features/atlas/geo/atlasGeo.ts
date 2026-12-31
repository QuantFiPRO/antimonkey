import type { LonLat } from "../../../../data/atlas/atlas";
import type { Point,Box,Viewport } from "../camera/atlasCamera";

// ─── Marker layout ──────────────────────────────────────────────────────────

export interface ScreenItem {
  id: string;
  x: number;
  y: number;
  radius?: number;
}

/**
 * Groups of items closer than `minDistance` screen px, chained: if A is near B
 * and B near C, all three are one group. Groups and their members keep input
 * order, so the same view always lays out the same way.
 */
export function clusterByDistance(items: readonly ScreenItem[], minDistance: number): string[][] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  if (minDistance <= 0) return items.map(item => [item.id]);
  const cellSize = Math.max(minDistance, 2 * Math.max(0, ...items.map(item => item.radius ?? 0)) + 4);
  // Only points in this cell or its eight neighbours can be within the
  // threshold. Preserve the original union and output order for stable fans.
  const cells = new Map<string, number[]>();
  for (let i = 0; i < items.length; i++) {
    const cx = Math.floor(items[i].x / cellSize);
    const cy = Math.floor(items[i].y / cellSize);
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
      for (const j of cells.get(`${x},${y}`) ?? []) {
        const dx = items[i].x - items[j].x;
        const dy = items[i].y - items[j].y;
        const distance = items[i].radius === undefined && items[j].radius === undefined ? minDistance : Math.max(minDistance, (items[i].radius ?? 0) + (items[j].radius ?? 0) + 4);
        if (dx * dx + dy * dy < distance * distance) {
          const a = find(i);
          const b = find(j);
          if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
        }
      }
    }
    const key = `${cx},${cy}`;
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  }
  const groups = new Map<number, string[]>();
  items.forEach((item, i) => {
    const root = find(i);
    const group = groups.get(root);
    if (group) group.push(item.id);
    else groups.set(root, [item.id]);
  });
  return [...groups.values()];
}

/**
 * Offsets that fan `count` markers out around a shared point, at least `gap`
 * px apart along the ring. Two sit side by side; more start at twelve o'clock
 * and run clockwise.
 */
export function spiderOffsets(count: number, gap = 20): Point[] {
  if (count <= 1) return [[0, 0]];
  const radius = Math.max(16, (gap * count) / (2 * Math.PI));
  const start = count === 2 ? 0 : -Math.PI / 2;
  return Array.from({ length: count }, (_, i) => {
    const angle = start + (i * 2 * Math.PI) / count;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as Point;
  });
}

export function centroid(points: readonly Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
  }
  return [x / points.length, y / points.length];
}

/**
 * A gentle arc from `a` to `b`, bowed to the left of the direction of travel,
 * so several flows into one point read as a sweep rather than a starburst.
 */
export function arcPath(a: Point, b: Point, bend = 0.2): string {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const f = (n: number) => n.toFixed(1);
  if (Math.hypot(dx, dy) < 1) return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`;
  const cx = (a[0] + b[0]) / 2 + dy * bend;
  const cy = (a[1] + b[1]) / 2 - dx * bend;
  return `M${f(a[0])} ${f(a[1])}Q${f(cx)} ${f(cy)} ${f(b[0])} ${f(b[1])}`;
}

// ─── Labels ─────────────────────────────────────────────────────────────────

/**
 * Width of `text` in the UI face at `fontSize` px — an estimate from average
 * Segoe UI advances, good to a few px, so layout stays deterministic and never
 * waits on the DOM.
 */
export function estimateTextWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) {
    if (ch === " ") em += 0.27;
    else if (/[il.,'’|!:;]/.test(ch)) em += 0.26;
    else if (/[fjrt()\-–]/.test(ch)) em += 0.36;
    else if (/[mwMW]/.test(ch)) em += 0.84;
    else if (/[A-Z]/.test(ch)) em += 0.64;
    else if (/[0-9]/.test(ch)) em += 0.56;
    else em += 0.52;
  }
  return Math.ceil(em * fontSize);
}

export interface LabelRequest {
  id: string;
  x: number;
  y: number;
  text: string;
  /** Higher places first and wins a contested spot. */
  priority: number;
  radius?: number;
}

export type LabelSide = "right" | "left" | "above" | "below";

export interface PlacedLabel {
  id: string;
  text: string;
  /** Text anchor point (SVG `x`/`y` with the given `anchor`, baseline-centred). */
  x: number;
  y: number;
  anchor: "start" | "end" | "middle";
  side: LabelSide;
  box: Box;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Greedy label placement: each label, highest priority first, takes the first
 * of right / left / above / below that stays inside the viewport and clear of
 * every placed label, every `blocked` box and every marker but its own. A
 * label with nowhere to go is left out rather than drawn over something.
 */
export function placeLabels(
  requests: readonly LabelRequest[],
  markers: readonly ScreenItem[],
  vp: Viewport,
  opts: { fontSize: number; gap: number; markerRadius: number; margin?: number; blocked?: readonly Box[] },
): PlacedLabel[] {
  const { fontSize, markerRadius } = opts;
  const margin = opts.margin ?? 2;
  const blocked = opts.blocked ?? [];
  const h = Math.ceil(fontSize * 1.3);
  const markerBoxes = markers.map((m) => ({
    id: m.id,
    box: { x0: m.x - (m.radius ?? markerRadius), y0: m.y - (m.radius ?? markerRadius), x1: m.x + (m.radius ?? markerRadius), y1: m.y + (m.radius ?? markerRadius) },
  }));
  const placed: PlacedLabel[] = [];
  const order = requests
    .map((request, index) => ({ request, index }))
    .sort((a, b) => b.request.priority - a.request.priority || a.index - b.index);

  for (const { request } of order) {
    const w = estimateTextWidth(request.text, fontSize);
    const { x, y } = request;
    const gap = Math.max(opts.gap, (request.radius ?? 0) + 4);
    const candidates: Array<Omit<PlacedLabel, "id" | "text">> = [
      { side: "right", anchor: "start", x: x + gap, y, box: { x0: x + gap, y0: y - h / 2, x1: x + gap + w, y1: y + h / 2 } },
      { side: "left", anchor: "end", x: x - gap, y, box: { x0: x - gap - w, y0: y - h / 2, x1: x - gap, y1: y + h / 2 } },
      { side: "above", anchor: "middle", x, y: y - gap - h / 2, box: { x0: x - w / 2, y0: y - gap - h, x1: x + w / 2, y1: y - gap } },
      { side: "below", anchor: "middle", x, y: y + gap + h / 2, box: { x0: x - w / 2, y0: y + gap, x1: x + w / 2, y1: y + gap + h } },
    ];
    const spot = candidates.find(
      (c) =>
        c.box.x0 >= margin &&
        c.box.y0 >= margin &&
        c.box.x1 <= vp.width - margin &&
        c.box.y1 <= vp.height - margin &&
        !placed.some((p) => overlaps(p.box, c.box)) &&
        !blocked.some((b) => overlaps(b, c.box)) &&
        !markerBoxes.some((m) => m.id !== request.id && overlaps(m.box, c.box)),
    );
    if (spot) placed.push({ id: request.id, text: request.text, ...spot });
  }
  return placed;
}

// ─── Readouts ───────────────────────────────────────────────────────────────

/** "47.599° N  115.338° W" — the hemisphere letters, never signed degrees. */
export function formatLonLat(at: LonLat, digits = 3): string {
  const [lon, lat] = at;
  const ns = `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? "N" : "S"}`;
  const ew = `${Math.abs(lon).toFixed(digits)}° ${lon >= 0 ? "E" : "W"}`;
  return `${ns}  ${ew}`;
}

export { PLANE_WIDTH, PLANE_HEIGHT, WORLD_FILL, MIN_ZOOM, MAX_ZOOM, type Point, type Box, type Viewport, type Camera, atlasProjection, projectLonLat, invertPoint, baseZoom, relativeZoom, worldCamera, clampCamera, toScreen, toPlane, planeTransform, panBy, cameraRevealing, zoomAround, fitBox, pointsBox, lonLatBox, sameCamera, flightPath } from "../camera/atlasCamera";

export { WORLD_VIEW_ZOOM, WORLD_VIEW_DROP, WORLD_VIEW_SOUTH_EDGE_LAT, worldViewCamera } from "../camera/atlasWorldCamera";
