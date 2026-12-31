import manifest from "../../../../assets/thompson-falls-v13.manifest.json";
import { SITE_LAYOUT,blenderSiteObstacles,exportedGroundHeight,type SiteLane } from "../layout/site/blenderSiteData";
import {
type P2,
type LaneSurface,
EARTHWORK,
laneLift,
resampleEven,
smoothCentreline,
buildIndex,
laneNearest,
crowned,
solveLongSection,
} from "./blenderRoadGeometry";

// ---- the site's lanes ----

type RoadPoint = readonly [number, number, number];
interface ManifestRoad { name: string; width: number; points: readonly RoadPoint[] }
/** Exported roads that stay drawn (the replaced V11 loop is hidden). */
const keptRoads = () => (manifest.roads as unknown as ManifestRoad[]).filter(road => !SITE_LAYOUT.lanes.some(lane => lane.replaces === `Road_${road.name}` || lane.name === road.name));
/** Ground features that a lane may grade over: roads, yard and terrain overlays, and the bank drain
 * (it starts below the loop road and now emerges from its fill, like a culvert). */
const GRADED_OVER = /^(Road_|Terrain_|Legacy_IndustrialYard|Visible_BasinBank_DrainLine)/;
/** Points along everything standing on the ground: obstacle outlines (every 0.5 m), poles and yard equipment. */
function keepOutPoints(): P2[] {
  const out: P2[] = [];
  for (const item of blenderSiteObstacles()) {
    if (GRADED_OVER.test(item.name)) continue;
    const fp = item.footprint;
    for (let i = 0; i < fp.length; i++) {
      const [ax, az] = fp[i], [bx, bz] = fp[(i + 1) % fp.length], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / .5));
      for (let k = 0; k < n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
    }
  }
  for (const pole of SITE_LAYOUT.power.poles) out.push([pole.at[0], pole.at[1]]);
  for (const item of SITE_LAYOUT.equipment) if (item.at) {
    const [x, , z] = item.at, r = item.radius ?? Math.max(item.size?.[0] ?? 1, item.size?.[2] ?? 1) / 2;
    for (let k = 0; k < 8; k++) out.push([x + r * Math.cos(k * Math.PI / 4), z + r * Math.sin(k * Math.PI / 4)]);
  }
  return out;
}

/** Builds one lane's surface. Earlier lanes (`built`) pin this one where it starts or ends on them. */
export function buildLaneSurface(lane: SiteLane, built: readonly LaneSurface[] = [], keepOut: readonly P2[] = keepOutPoints()): LaneSurface {
  const E = EARTHWORK, half = lane.width / 2, lift = laneLift(lane.name);
  const { x, z, length } = resampleEven(smoothCentreline(lane.points), E.step);
  const n = x.length, spacing = length / (n - 1);
  const s = Float64Array.from({ length: n }, (_, i) => i * spacing);
  const ground = new Float64Array(n), lower = new Float64Array(n).fill(-Infinity), upper = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    let sum = 0, high = -Infinity;
    for (const k of [-1, -.5, 0, .5, 1]) { const g = exportedGroundHeight(x[i] + nx * half * k, z[i] + nz * half * k); sum += g; high = Math.max(high, g); }
    ground[i] = sum / 5;
    lower[i] = high - E.maxCut + E.crown * half;
  }
  const index = buildIndex(x, z, half + E.toe + E.reach);
  const draft = { name: lane.name, width: lane.width, half, lift, x, z, s, h: ground, spacing, length, ground, pinned: [], held: [], lower, upper, reach: E.reach, index } satisfies LaneSurface;
  const pins = new Map<number, number>(), held = new Set<number>();
  const sampleOf = (at: number) => Math.max(0, Math.min(n - 1, Math.round(at / spacing)));
  // Ends meet the road they join: an earlier lane's surface, or an exported road's own height
  // (this ribbon a centimetre above it).
  const roads = keptRoads();
  const pinEnd = (i: number) => {
    for (const other of built) {
      const hit = laneNearest(other, x[i], z[i]);
      if (hit && hit.distance <= other.half + E.toe) { pins.set(i, crowned(other, hit.s, hit.distance)); return; }
    }
    let best = 3, height: number | null = null;
    for (const road of roads) for (const [px, py, pz] of road.points) { const d = Math.hypot(px - x[i], pz - z[i]); if (d < best) { best = d; height = py; } }
    if (height !== null) pins.set(i, height + .01 - lift);
  };
  pinEnd(0); pinEnd(n - 1);
  // Exported roads that end on this lane (a spur mouth): the lane passes at their height.
  for (const road of roads) for (const [px, py, pz] of [road.points[0], road.points[road.points.length - 1]]) {
    const hit = laneNearest(draft, px, pz);
    if (!hit || hit.distance > half + E.toe) continue;
    const i = sampleOf(hit.s);
    if (i > 0 && i < n - 1) pins.set(i, py + .01 - lift + E.crown * Math.min(hit.distance, half));
  }
  // Nothing beside the lane is undermined or buried: the batter through each nearby point leaves
  // its ground within the tolerance. Bounds apply to both samples around the point.
  for (const [px, pz] of keepOut) {
    const hit = laneNearest(draft, px, pz);
    if (!hit) continue;
    const e = hit.distance - half;
    if (e > E.toe + E.reach) continue;
    const g = exportedGroundHeight(px, pz), crown = E.crown * Math.min(hit.distance, half);
    let lo: number, hi: number;
    if (e <= E.toe) { lo = g - E.tolerance + crown; hi = g + E.tolerance + crown; }
    else { const d = e - E.toe, edge = E.crown * half; lo = g - E.tolerance - E.cutSlope * d + edge; hi = g + E.tolerance + E.fillSlope * d + edge; }
    const u = hit.s / spacing, i0 = Math.max(0, Math.min(n - 1, Math.floor(u))), i1 = Math.min(n - 1, i0 + 1);
    for (const i of [i0, i1]) { lower[i] = Math.max(lower[i], lo); upper[i] = Math.min(upper[i], hi); }
  }
  // Widen every bound and pin along a vertical curve (parabolic out to the steepest grade, then
  // straight), so the line can always reach them over a rounded crest or sag at a drivable grade;
  // fit the ground inside that corridor, then smooth the result within it.
  const rise = E.maxGrade * spacing, R = E.curveRadius, G = E.maxGrade;
  const curve = (d: number) => d <= G * R ? d * d / (2 * R) : G * d - G * G * R / 2;
  const seedLow = Float64Array.from(lower), seedHigh = Float64Array.from(upper);
  for (const [i, value] of pins) { seedLow[i] = Math.max(seedLow[i], value); seedHigh[i] = Math.min(seedHigh[i], value); }
  const low = new Float64Array(n).fill(-Infinity), high = new Float64Array(n).fill(Infinity);
  for (let j = 0; j < n; j++) {
    const lj = seedLow[j], hj = seedHigh[j];
    if (lj === -Infinity && hj === Infinity) continue;
    for (let i = 0; i < n; i++) {
      const q = curve(Math.abs(i - j) * spacing);
      if (lj - q > low[i]) low[i] = lj - q;
      if (hj + q < high[i]) high[i] = hj + q;
    }
  }
  for (let i = 0; i < n; i++) if (low[i] > high[i]) low[i] = high[i] = (low[i] + high[i]) / 2;
  const target = Float64Array.from(ground, (g, i) => Math.min(high[i], Math.max(low[i], g)));
  const h = solveLongSection(target, low, high, pins, E.smoothing, rise);
  for (let i = 0; i < n; i++) if (!pins.has(i) && (h[i] - lower[i] < 5e-3 || upper[i] - h[i] < 5e-3)) held.add(i);
  // The batters' real reach: the farthest point across any section where they still move the ground.
  let reach = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1, nx = -(z[b] - z[a]) / l, nz = (x[b] - x[a]) / l;
    const edge = h[i] - E.crown * half;
    for (const side of [-1, 1]) for (let d = .25; d <= E.reach; d += .25) {
      const o = (half + E.toe + d) * side, g = exportedGroundHeight(x[i] + nx * o, z[i] + nz * o);
      if (g < edge - E.fillSlope * d || g > edge + E.cutSlope * d) reach = Math.max(reach, d);
    }
  }
  reach = Math.min(E.reach, reach + 1.5);
  const surface = { ...draft, h, reach, index: buildIndex(x, z, half + E.toe + reach), pinned: [...pins.keys()].sort((a, b) => a - b), held: [...held].sort((a, b) => a - b) };
  return surface;
}

let surfaceCache: LaneSurface[] | null = null;
/** The V15 lanes as graded surfaces, in layout order (each pinned to the ones before it). */
export function siteLaneSurfaces(): readonly LaneSurface[] {
  if (surfaceCache) return surfaceCache;
  const keepOut = keepOutPoints(), out: LaneSurface[] = [];
  for (const lane of SITE_LAYOUT.lanes) out.push(buildLaneSurface(lane, out, keepOut));
  return surfaceCache = out;
}
export const siteLaneSurface = (name: string) => siteLaneSurfaces().find(lane => lane.name === name);

// ---- graded ground ----

/**
 * The ground after grading, at (x, z), from its exported height y: the road band and its toe take
 * the road's level (the band a few centimetres under the ribbon), batters clamp the ground between
 * the fill and cut slopes, and beyond their reach the ground is unchanged.
 */
export function gradeGround(x: number, z: number, y: number, lanes: readonly LaneSurface[] = siteLaneSurfaces()): number {
  const E = EARTHWORK;
  let bandE = Infinity, band = y, lo = -Infinity, hi = Infinity, near = false;
  for (const lane of lanes) {
    const hit = laneNearest(lane, x, z);
    if (!hit) continue;
    const e = hit.distance - lane.half;
    if (e > E.toe + lane.reach) continue;
    const edge = crowned(lane, hit.s, lane.half);
    if (e <= E.toe) {
      if (e < bandE) { bandE = e; band = e <= 0 ? crowned(lane, hit.s, hit.distance) - E.bandDrop : edge - E.bandDrop * (1 - e / E.toe); }
    } else {
      const d = e - E.toe;
      lo = Math.max(lo, edge - E.fillSlope * d); hi = Math.min(hi, edge + E.cutSlope * d); near = true;
    }
  }
  if (bandE <= E.toe) return band;
  if (!near) return y;
  if (lo > hi) return (lo + hi) / 2;
  return Math.min(hi, Math.max(lo, y));
}
/** The drawn road surface at (x, z) when the point is on a lane (the highest ribbon there), else null. */
export function laneSurfaceHeight(x: number, z: number, lanes: readonly LaneSurface[] = siteLaneSurfaces()): number | null {
  let top: number | null = null;
  for (const lane of lanes) {
    const hit = laneNearest(lane, x, z);
    if (!hit || hit.distance > lane.half) continue;
    const y = crowned(lane, hit.s, hit.distance) + lane.lift;
    if (top === null || y > top) top = y;
  }
  return top;
}
/**
 * The site's ground for anything standing or driving on it: the drawn ribbon on a lane, the graded
 * ground beside it and the exported ground elsewhere. Vehicles, poles, equipment, contact shadows
 * and the terrain grading all read this one surface.
 */
export function siteGroundHeight(x: number, z: number): number {
  return laneSurfaceHeight(x, z) ?? gradeGround(x, z, exportedGroundHeight(x, z));
}

export { EARTHWORK, LANE_LIFT, smoothCentreline, type LaneSurface, laneNearest, laneHeightAt, solveLongSection } from "./blenderRoadGeometry";

export { cellKey, pointKey, refineGridCells, renormalise } from "./blenderRoadGrid";
