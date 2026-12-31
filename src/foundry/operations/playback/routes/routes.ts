import { DAY_MS,dateBounds,dayTime,effectiveTime,facilitySince,isPlanned } from "../../production/model";
import { easeLeg,pointAlong,type GroundPoint } from "../../../procedural/terrain/layout/layout";
import { activitySeconds,emptyPose,sampleTravel,travelPath,type TravelPath } from "../activity";
import type { FoundryState,HistoricalEvent,RouteId } from "../../types";
import { type StageState,type ProcessRoute,type RouteStage,type StagePath,type MaterialForm,CYCLE_DAYS } from "./routeDefinitions";

export interface RouteProgress {
  /** Stages material can reach now: the contiguous run of activated stages from the origin. */
  reachable: number;
  stages: readonly StageState[];
  /** An imprecise activating event whose interval contains the playhead. */
  window: HistoricalEvent | null;
}
/**
 * The one documented season: restart April 2, 2026 to the end of October (the 2025 campaign
 * ceased in early November for winter). No 2027–28 mining is stated, so none is drawn.
 */
export function stibniteMiningSeason(at: number): boolean {
  return at >= dayTime("2026-04-02") && at < dayTime("2026-11-01");
}
/**
 * Whether a route may be offered at all. Stibnite Hill → Radersburg needs both ends in hand:
 * Stibnite Hill (re-acquired from May 2025) and the Radersburg mill (closed January 16, 2026).
 * Bolivian flake appears once it has landed.
 */
export function routeVisible(route: RouteId, state: FoundryState): boolean {
  if (route === "bolivia") return state.routes.bolivia === "arrived" || state.routes.bolivia === "processing";
  if (route === "stibnite") return state.facilities["stibnite-hill"].status !== "unknown" && state.facilities.radersburg.status !== "unknown";
  return true;
}
/** Both ends of the Stibnite Hill route held, by actual evidence, at `at`. */
function stibniteSitesHeld(at: number, ledger: readonly HistoricalEvent[]) {
  const hill = facilitySince("stibnite-hill", ledger), mill = facilitySince("radersburg", ledger);
  return hill !== null && mill !== null && at >= hill && at >= mill;
}
/** First documented DLA deliveries occurred in June; month precision enters at month end. */
export function dlaDispatchAvailable(at: number): boolean { return at >= dayTime("2026-06-30"); }
/** Pure function of the playhead and ledger. Targets never activate a stage. */
export function routeProgress(route: ProcessRoute, at: number, ledger: readonly HistoricalEvent[]): RouteProgress {
  if (route.id === "stibnite" && (!stibniteMiningSeason(at) || !stibniteSitesHeld(at, ledger))) return { reachable: 0, stages: route.stages.map(() => "not-yet"), window: null };
  const byId = new Map(ledger.map(event => [event.id, event]));
  let window: HistoricalEvent | null = null;
  const stages = route.stages.map((stage): StageState => {
    const event = byId.get(stage.activatedBy);
    if (!event || isPlanned(event)) return "not-yet";
    if (effectiveTime(event) <= at) return "active";
    if (dateBounds(event.when)[0] <= at) { window ??= event; return "pending"; }
    return "not-yet";
  });
  const reachable = stages.findIndex(state => state !== "active");
  return { reachable: reachable === -1 ? stages.length : reachable, stages, window };
}
export const stagePath = (stage: RouteStage, legacy: boolean) => (legacy && stage.legacyPath) || stage.path;
const switchFraction = ({ points, switchAt }: StagePath) => {
  if (switchAt === undefined) return Infinity;
  const lengths = points.slice(1).map((point, i) => Math.hypot(point[0] - points[i][0], point[1] - points[i][1]));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return total ? lengths.slice(0, switchAt).reduce((sum, length) => sum + length, 0) / total : 0;
};
export interface Parcel {
  stage: number;
  form: MaterialForm;
  x: number;
  z: number;
  angle: number;
  moving: boolean;
  /** Parked at the last reachable stage because the next one is undocumented or unknown. */
  held: boolean;
}
/**
 * Where illustrative parcel `index` of `count` is at historical time `at`. A pure function of its
 * inputs, so scrubbing anywhere reproduces the same picture. Material never passes `reachable`.
 */
export function routeParcel(route: ProcessRoute, at: number, index: number, count: number, reachable: number, legacy = false): Parcel | null {
  if (reachable <= 0 || count <= 0) return null;
  const stages = route.stages.slice(0, reachable);
  // A route that stops short of its end parks parcels at the frontier instead of inventing what follows.
  const hold = reachable < route.stages.length || route.stages[reachable - 1].certainty === "unknown" ? 1.2 : 0;
  const total = stages.reduce((sum, stage) => sum + stage.travel + stage.dwell, 0) + hold;
  let t = ((at / DAY_MS / CYCLE_DAYS + index / count) % 1 + 1) % 1 * total;
  // Small, repeatable offsets keep parked parcels from stacking on one point.
  const jitter = (axis: number) => (((index * 7 + axis * 3) % 5) - 2) * 0.55;
  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i], path = stagePath(stage, legacy);
    if (t < stage.travel) {
      const progress = t / stage.travel, point = pointAlong(path.points, progress);
      const form = stage.switchForm && progress >= switchFraction(path) ? stage.switchForm : stage.form;
      return { stage: i, form, x: point.x, z: point.z, angle: point.angle, moving: true, held: false };
    }
    t -= stage.travel;
    const last = i === stages.length - 1;
    if (t < stage.dwell || last) {
      const point = pointAlong(path.points, 1);
      const form = stage.dwellForm ?? stage.switchForm ?? stage.form;
      return { stage: i, form, x: point.x + jitter(0), z: point.z + jitter(1), angle: point.angle, moving: false, held: last && hold > 0 && t >= stage.dwell };
    }
    t -= stage.dwell;
  }
  return null;
}
/** The stage most parcels currently occupy — what the stage rail highlights. */
export function leadStage(route: ProcessRoute, at: number, reachable: number, legacy = false): number | null {
  const first = routeParcel(route, at, 0, 1, reachable, legacy);
  return first ? first.stage : null;
}

export type TruckRole = "receive" | "dispatch";
export interface TruckPose { x: number; z: number; angle: number; loaded: boolean }
const truckPaths = new WeakMap<readonly GroundPoint[], TravelPath>();
const truckPath = (path: readonly GroundPoint[]) => { let cached = truckPaths.get(path); if (!cached) { cached = travelPath(path); truckPaths.set(path, cached); } return cached; };
/**
 * One illustrative truck per role, at yard speed with independent dwell/off-site time.
 * Parcel tokens are a process explanation; neither cycle represents shipment volume.
 */
export function truckPose(route: ProcessRoute, at: number, role: TruckRole, reachable: number, paths: Record<"receiveIn" | "receiveOut" | "dispatchIn" | "dispatchOut", readonly GroundPoint[]>): TruckPose | null {
  if (route.scene !== "thompson-falls" || reachable <= 0) return null;
  if (role === "receive" ? route.stages[0].id !== "receiving" : !route.stages.slice(0, reachable).some(stage => stage.id === "dispatch")) return null;
  const inbound = truckPath(role === "receive" ? paths.receiveIn : paths.dispatchIn), outbound = truckPath(role === "receive" ? paths.receiveOut : paths.dispatchOut);
  const arrive = inbound.total / 4.5, depart = outbound.total / 4.5, dwell = role === "receive" ? 22 : 31, rest = role === "receive" ? 59 : 83;
  const period = arrive + dwell + depart + rest, seconds = activitySeconds(at) + (role === "receive" ? 0 : 61);
  const t = ((seconds % period) + period) % period;
  if (t >= arrive + dwell + depart) return null;
  const out = emptyPose();
  if (t < arrive) sampleTravel(inbound, easeLeg(t / arrive) * inbound.total, out);
  else if (t < arrive + dwell) sampleTravel(inbound, inbound.total, out);
  else sampleTravel(outbound, easeLeg((t - arrive - dwell) / depart) * outbound.total, out);
  out.loaded = role === "receive" ? t < arrive + dwell / 2 : t >= arrive + dwell / 2;
  return out;
}

export { type MaterialForm, type RouteStage, type ProcessRoute, FLOW_OPACITY, CYCLE_DAYS, ROUTE_ORDER, ROUTES, type StageState } from "./routeDefinitions";
