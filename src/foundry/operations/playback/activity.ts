import { dayTime } from "../production/model";
import { FOUNDRY_PACING } from "../production/capacity/pacing";
import { lower, upper, TRUCK_PATHS, type GroundPoint } from "../../procedural/terrain/layout/layout";
import { ROADS } from "../site";
import { CONSTRUCTION_WINDOWS, constructionAt, miningAt } from "../construction/construction";
import { MINE_ACCESS } from "../construction/earthworks";


/** Reusable distance tables: the frame loop performs no path slicing or allocation. */
export interface TravelPath { points: readonly GroundPoint[]; lengths: readonly number[]; total: number }
export function travelPath(points: readonly GroundPoint[]): TravelPath {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return { points, lengths, total: lengths[lengths.length - 1] };
}
export interface ActorPose { x: number; z: number; angle: number; visible: boolean; moving: boolean; traveling: boolean; work: number; loaded: boolean }
export const emptyPose = (): ActorPose => ({ x: 0, z: 0, angle: 0, visible: false, moving: false, traveling: false, work: 0, loaded: false });
export function sampleTravel(path: TravelPath, distance: number, out: ActorPose, reverse = false) {
  const d = Math.max(0, Math.min(path.total, distance));
  let i = 1;
  while (i < path.lengths.length - 1 && path.lengths[i] < d) i++;
  const a = path.points[i - 1], b = path.points[i], span = path.lengths[i] - path.lengths[i - 1];
  const t = span > 0 ? (d - path.lengths[i - 1]) / span : 0;
  out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t;
  // Steering follows the chord around the current axle position rather than snapping at vertices.
  const rear = Math.max(0, d - 1.2), front = Math.min(path.total, d + 1.2);
  let ri = i, fi = i;
  while (ri > 1 && path.lengths[ri - 1] > rear) ri--;
  while (fi < path.lengths.length - 1 && path.lengths[fi] < front) fi++;
  const ra = path.points[ri - 1], rb = path.points[ri], fa = path.points[fi - 1], fb = path.points[fi];
  const rt = (rear - path.lengths[ri - 1]) / (path.lengths[ri] - path.lengths[ri - 1] || 1);
  const ft = (front - path.lengths[fi - 1]) / (path.lengths[fi] - path.lengths[fi - 1] || 1);
  out.angle = Math.atan2(fa[0] + (fb[0] - fa[0]) * ft - ra[0] - (rb[0] - ra[0]) * rt, fa[1] + (fb[1] - fa[1]) * ft - ra[1] - (rb[1] - ra[1]) * rt) + (reverse ? Math.PI : 0);
}
export const ACTIVITY_EPOCH = dayTime("2025-04-01");
/**
 * Same pace as playback: 20 seconds per 30.4375 historical days from the epoch on. Before it
 * (V16's 2024 history) the clock runs through the playback pacing, so activity keeps a real-time
 * pace while quiet weeks speed up and the DoD visit week slows down. Not actual shifts.
 */
export const activitySeconds = (at: number) => FOUNDRY_PACING.activitySeconds(at);
const access = [...ROADS["access-east"].points].reverse();
const parking = ROADS["parking-access"].points;
export const PARKING_SLOTS = [3, 7.2, 11.4, 15.6].map(x => lower(x, -1.4));
const carPaths = PARKING_SLOTS.map((slot, i) => travelPath([[175, 36], [100, 36], [67, 36], ...access, ...parking.filter(p => p[0] > slot[0] + 1), lower(3 + i * 4.2, 3.7), slot]));
const workerPaths = PARKING_SLOTS.map((slot, i) => travelPath([[slot[0] + 1.35, slot[1]], lower(4.35 + i * 4.2, -4.8), lower(i % 2 ? -26 : -14, -4.8), lower(i % 2 ? -26 : -14, i % 2 ? -3.7 : -4.05)]));
const west = ROADS.wrap.points;
const mineJoin = west.findIndex(p => Math.hypot(p[0] - 63.5, p[1] + 34.5) < 1);
const mineHaul = travelPath([MINE_ACCESS[MINE_ACCESS.length - 1], ...[...MINE_ACCESS].reverse().slice(1), ...west.slice(0, mineJoin + 1).reverse(), [-100, 36], [-175, 36]]);
const buildPath = travelPath([[-175, 36], [-52, 36], ...west.slice(0, west.findIndex(p => p[1] < -28)), ...ROADS["construction-link"].points, ...ROADS["ramp-west"].points.slice(8), ...ROADS["construction-access"].points]);

export type ActorKind = "car" | "pickup" | "worker" | "loader" | "forklift" | "mixer" | "pump" | "crane" | "excavator" | "haul" | "transport";
export interface Actor {
  id: string; kind: ActorKind; path: TravelPath; speed: number; dwell: number; rest: number; offset: number;
  era?: "preparation" | "foundation" | "steel" | "enclosure" | "equipment" | "mine";
  driver?: number; stationary?: boolean; heading?: number;
}
export const ACTORS: readonly Actor[] = [
  ...carPaths.map((path, i): Actor => ({ id: `commuter-${i}`, kind: i % 2 ? "pickup" : "car", path, speed: 4.8, dwell: 190, rest: 55 + i * 11, offset: i * 61, driver: i })),
  ...workerPaths.map((path, i): Actor => ({ id: `employee-${i}`, kind: "worker", path, speed: 1.25, dwell: 110, rest: 80, offset: i * 61, driver: i })),
  { id: "yard-loader", kind: "loader", path: travelPath([upper(-3, .1), upper(8, .1), upper(12, .1)]), speed: 1.8, dwell: 9, rest: 28, offset: 11 },
  { id: "yard-forklift", kind: "forklift", path: travelPath([upper(-13.5, -1.5), upper(-11, -1.5), upper(-8, -1.5)]), speed: 1.4, dwell: 7, rest: 31, offset: 37 },
  { id: "store-worker", kind: "worker", path: travelPath([[29.8, -9], [29.8, -.8], [18, -.8], [17.2, -1.4]]), speed: 1.1, dwell: 22, rest: 48, offset: 53 },
  { id: "site-excavator", kind: "excavator", path: buildPath, speed: 2.3, dwell: 60, rest: 30, offset: 14, era: "preparation", heading: Math.PI / 2 },
  { id: "concrete-mixer", kind: "mixer", path: buildPath, speed: 3, dwell: 24, rest: 39, offset: 2, era: "foundation" },
  { id: "concrete-pump", kind: "pump", path: travelPath([...buildPath.points.slice(0, -12), [-36, -18], [-35, -16]]), speed: 3, dwell: 140, rest: 8, offset: 75, era: "foundation", heading: Math.PI / 2 },
  { id: "pour-worker-1", kind: "worker", path: travelPath([[-29, -18], [-29, -3]]), speed: .8, dwell: 10, rest: 9, offset: 12, era: "foundation" },
  { id: "pour-worker-2", kind: "worker", path: travelPath([[-20, -19], [-9, -19]]), speed: .7, dwell: 12, rest: 11, offset: 25, era: "foundation" },
  { id: "pour-worker-3", kind: "worker", path: travelPath([[-19, -.2], [-5, -.2]]), speed: .8, dwell: 9, rest: 13, offset: 39, era: "foundation" },
  { id: "steel-crane", kind: "crane", path: buildPath, speed: 2, dwell: 120, rest: 24, offset: 31, era: "steel", heading: Math.PI / 2 },
  { id: "cladding-lift", kind: "crane", path: buildPath, speed: 2, dwell: 130, rest: 24, offset: 19, era: "enclosure", heading: Math.PI / 2 },
  { id: "equipment-transport", kind: "transport", path: buildPath, speed: 2.5, dwell: 35, rest: 51, offset: 5, era: "equipment" },
  { id: "mine-excavator", kind: "excavator", path: travelPath([...MINE_ACCESS, [77, -52], [68, -52]]), speed: 1.6, dwell: 100, rest: 15, offset: 0, era: "mine", heading: 0 },
  { id: "mine-haul", kind: "haul", path: travelPath([...mineHaul.points].reverse()), speed: 3.2, dwell: 3, rest: 47, offset: 36, era: "mine" },
];
const mod = (n: number, d: number) => ((n % d) + d) % d;
export function activityContext(at: number, reduced: boolean) {
  return { construction: constructionAt(at), mine: miningAt(at), seconds: reduced ? 110 : activitySeconds(at) };
}
/** Mutates one caller-owned pose. Nothing accumulates, so pause, rewind and seek are exact. */
export function actorPose(actor: Actor, at: number, reduced: boolean, forecast: boolean, out: ActorPose, context = activityContext(at, reduced)): ActorPose {
  out.visible = !forecast; out.moving = false; out.traveling = false; out.work = 0; out.loaded = false;
  if (forecast) return out;
  const { construction, mine } = context;
  let seconds = context.seconds;
  if (actor.era && (actor.era === "mine" ? !mine.active : actor.era !== construction.phase)) { out.visible = false; return out; }
  if (actor.stationary) {
    sampleTravel(actor.path, 0, out); out.angle = actor.heading ?? out.angle; out.work = reduced ? 0 : Math.max(0, Math.sin(seconds * .45 + actor.offset)); return out;
  }
  if (actor.kind === "worker" && actor.driver !== undefined) {
    const car = ACTORS[actor.driver], drive = car.path.total / car.speed, period = drive * 2 + car.dwell + car.rest;
    const t = mod(seconds + actor.offset, period) - drive - 5, walk = actor.path.total / actor.speed;
    const returnAt = car.dwell - walk - 12;
    out.visible = t >= 0 && ((t <= walk) || (t >= returnAt && t <= returnAt + walk));
    const returning = t >= returnAt;
    sampleTravel(actor.path, returning ? actor.path.total - (t - returnAt) * actor.speed : t * actor.speed, out, returning);
    out.traveling = out.visible; out.moving = out.visible && !reduced; out.work = out.moving ? Math.sin(seconds * 8) : 0; return out;
  }
  const travel = actor.path.total / actor.speed, period = travel * 2 + actor.dwell + actor.rest;
  if (actor.era && actor.kind !== "worker") {
    // Enter near the work area at each illustrated phase, then dwell and depart.
    // Long-distance mobilization occurred off-screen; no in-yard path jumps.
    const start = actor.era === "mine" ? (at < MINE_RESTART ? MINE_START : MINE_RESTART) : CONSTRUCTION_WINDOWS[actor.era][0];
    seconds = (reduced ? 14 : activitySeconds(at) - activitySeconds(start)) + travel - 8 - actor.offset + actor.offset % 5;
  }
  const t = mod(seconds + actor.offset, period);
  const returning = t >= travel + actor.dwell;
  out.visible = t < period - actor.rest;
  if (actor.kind === "loader" || actor.kind === "forklift") out.visible = true;
  const distance = returning ? actor.path.total - (t - travel - actor.dwell) * actor.speed : Math.min(actor.path.total, t * actor.speed);
  sampleTravel(actor.path, distance, out, returning);
  out.traveling = out.visible && (t < travel || (returning && t < period - actor.rest));
  out.moving = out.traveling && !reduced;
  out.work = !out.moving && t >= travel && t < travel + actor.dwell && !reduced ? Math.max(0, Math.sin(seconds * .6)) : 0;
  out.loaded = actor.kind === "haul" ? t >= travel + actor.dwell / 2 : actor.kind === "transport" ? !returning : returning;
  if (!out.traveling && actor.heading !== undefined) out.angle = actor.heading;
  if (actor.kind === "worker") { out.visible = out.moving; out.work = out.moving ? Math.sin(seconds * 8) : 0; }
  return out;
}
export const FACILITY_TRUCK_PATHS = TRUCK_PATHS;
const MINE_START = dayTime("2025-10-07"), MINE_RESTART = dayTime("2026-04-02");
