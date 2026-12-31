import { activitySeconds } from "../../../operations/playback/activity";
import { constructionAt } from "../../../operations/construction/construction";
import {
type BlenderActor,
type BlenderActorPose,BLENDER_TRAFFIC_CYCLE,BLENDER_SEMI_PATH,mod,
coupleTrailer,
V13_ACTORS,
resetPose,
commuter,
commuterDelay,
employee,
semi,
forklift,
excavator,
loader,
crew
} from "./blenderActivityMotion";
import {
type SitePlan,
evalPlan,
SITE_DAY,
type SiteTrip,
siteTripRuns,activeTrip,
siteLevel,
blenderActivityAtSeconds
} from "../schedule/blenderActivitySchedule";
import { LOT_PATHS,lotSchedule,LOT_WALKS,driverSchedule,V16_ACTORS,visitPose,VISIT } from "../traffic/blenderActivityParking";
import {
WALK_BAG_AISLE,
walkerTrip,
WALK_STORES,
WALK_SOUTH,
WALK_HALL_BARNS,
WALK_HALL_LANE,
GAP_PICK,
GAP_SLOTS,
gapTrip,
GAP_IDLE,
HALL_HAUL,
hallTrip,
HALL_IDLE,
STORE_BACK,
storeTrip,
storeLoaderArms,
} from "../actors/vehicles/blenderYardWork";
import { SITE_SEMI,BRANCH_IN,BRANCH_TRIP,isFlatbed,flatbedDeck,feedLoad } from "../../world/site/layout/site/blenderSiteDeliveries";

export { blenderSiteObstacles } from "../../world/site/layout/site/blenderSiteData";
export {
  BLENDER_ROADS,
  blenderGroundHeight,
  BLENDER_PATH_HEIGHTS,
  blenderPathHeight,
  BLENDER_CAR_TURN,
  BLENDER_CAR_PATH,
  BACKOUT_ROAD,
  BLENDER_CAR_BACKOUT,
  BLENDER_CAR_EXIT,
  BLENDER_SEMI_PATH,
  BLENDER_SEMI_TURN,
  BLENDER_WORKER_PATH,
  DECK_STACKS,
  DECK_STACK_X,
  deckPoint,
  BLENDER_LOADING_PATH,
  BLENDER_STAGING_PATH,
  BLENDER_EXCAVATOR_SPOT,
  BLENDER_LOADER_PATH,
  BLENDER_SLAB_TOP,
  BLENDER_PAD_WALKS,
  type ActorRig,
  type BlenderActor,
  type StageGroup,
  type BlenderActorPose,
  emptyBlenderPose,
  BLENDER_TRAFFIC_CYCLE,
  TRAILER,
  legDistance,
  legSpeed,
  DELIVERY,
  cycleCurve,
  EXCAVATOR_CYCLE,
} from "./blenderActivityMotion";
export {
  SITE_DAY,
  siteLevel,
  siteDayQuiet,
  siteTripRuns,
} from "../schedule/blenderActivitySchedule";
export { blenderActivityAtSeconds } from "../schedule/blenderActivitySchedule";

// ---- the V15 cast ----
const PAINT = { red: "#7a3a2c", silver: "#a7adb1", blue: "#33475a", white: "#e8e6df", yellow: "#c99a2e" } as const;
const trip = (start: number, plan: SitePlan, level: number, salt: number, quiet = false, chance?: readonly number[]): SiteTrip => ({ start, plan, level, salt, quiet, chance });
/** V16 opening-life trips run on pre-expansion (level 0) working days only. */
const PRE_EXPANSION = [1, 0, 0, 0, 0] as const;
const V15_ACTORS: readonly BlenderActor[] = [
  { id: "v15-car-a", rig: "pickup", kind: "car", path: LOT_PATHS[1].enter, role: "site", paint: PAINT.red, site: lotSchedule(0) },
  { id: "v15-car-b", rig: "sedan", kind: "car", path: LOT_PATHS[2].enter, role: "site", paint: PAINT.silver, site: lotSchedule(1) },
  { id: "v15-car-c", rig: "pickup", kind: "car", path: LOT_PATHS[0].enter, role: "site", paint: PAINT.blue, site: lotSchedule(2) },
  { id: "v15-driver-a", rig: "worker", kind: "worker", path: LOT_WALKS[1], role: "site", site: driverSchedule(0) },
  { id: "v15-driver-b", rig: "worker", kind: "worker", path: LOT_WALKS[2], role: "site", site: driverSchedule(1) },
  { id: "v15-driver-c", rig: "worker", kind: "worker", path: LOT_WALKS[0], role: "site", site: driverSchedule(2) },
  // Shift-change burst a quarter into the day; second rounds in the afternoon.
  { id: "v15-walk-bags", rig: "worker", kind: "worker", path: WALK_BAG_AISLE, role: "site", site: { trips: [trip(26, walkerTrip(WALK_BAG_AISLE, 30), 0, 21, true)] } },
  { id: "v15-walk-stores", rig: "worker", kind: "worker", path: WALK_STORES, role: "site", site: { trips: [trip(29, walkerTrip(WALK_STORES, 22), 1, 22, false, [0, .9, 1, 1, 1])] } },
  { id: "v15-walk-south", rig: "worker", kind: "worker", path: WALK_SOUTH, role: "site", site: { trips: [trip(32, walkerTrip(WALK_SOUTH, 12), 1, 23, true), trip(76, walkerTrip(WALK_SOUTH, 4), 2, 24), trip(42, walkerTrip(WALK_SOUTH, 8), 0, 38, false, PRE_EXPANSION)] } },
  { id: "v15-walk-hall", rig: "worker", kind: "worker", path: WALK_HALL_BARNS, role: "site", site: { trips: [trip(12, walkerTrip(WALK_HALL_BARNS, 10), 2, 25, true), trip(50, walkerTrip(WALK_HALL_BARNS, 6), 2, 26), trip(82, walkerTrip(WALK_HALL_BARNS, 4), 3, 27)] } },
  { id: "v15-walk-lane", rig: "worker", kind: "worker", path: WALK_HALL_LANE, role: "site", site: { trips: [trip(4, walkerTrip(WALK_HALL_LANE, 4, 1.4), 3, 28, false, [0, 0, 0, .8, 1])] } },
  { id: "v15-forklift-gap", rig: "forklift", kind: "forklift", path: GAP_PICK, role: "site", stages: [{ load: "bags", slots: GAP_SLOTS, count: "staged" }],
    site: { trips: [trip(8, gapTrip(0), 0, 31, true), trip(44, gapTrip(1), 1, 32), trip(80, gapTrip(2), 3, 33), trip(53, gapTrip(1), 0, 37, false, PRE_EXPANSION)], idle: { plan: GAP_IDLE, level: 0 }, stageSlots: 3 } },
  { id: "v15-forklift-hall", rig: "forklift", kind: "forklift", path: HALL_HAUL, role: "site", site: { trips: [trip(8, hallTrip, 2, 34, true)], idle: { plan: HALL_IDLE, level: 2 } } },
  { id: "v15-store-loader", rig: "loader", kind: "loader", path: STORE_BACK, role: "site", site: { trips: [trip(14, storeTrip, 2, 35, true), trip(64, storeTrip, 2, 36)] } },
  { id: "v15-feed-semi", rig: "semi", kind: "transport", path: BLENDER_SEMI_PATH, role: "site", paint: PAINT.white, vanBody: true, site: SITE_SEMI },
  { id: "v16-branch-pickup", rig: "pickup", kind: "car", path: BRANCH_IN, role: "site", paint: PAINT.white, site: { trips: [BRANCH_TRIP] } },
];

function sitePose(actor: BlenderActor, seconds: number, out: BlenderActorPose) {
  const schedule = actor.site!, active = activeTrip(schedule, seconds);
  if (active) {
    const k = active.k, s = evalPlan(active.trip.plan, k, out);
    if (actor.rig === "semi") {
      coupleTrailer(actor.path, s, out); out.cargo = null;
      out.van = !isFlatbed(active.trip);
      if (!out.van) out.deckBags = flatbedDeck(k);
      out.loaded = out.deckBags !== 0 || out.van;
    }
    else if (actor.rig === "loader") storeLoaderArms(k, out);
  } else if (schedule.idle && siteLevel(blenderActivityAtSeconds(seconds)) >= schedule.idle.level) {
    evalPlan(schedule.idle.plan, 0, out);
  }
  if (schedule.stageSlots && out.visible) {
    // Loads set down today rest in their slots until the quiet end of the day.
    const day = Math.floor(seconds / SITE_DAY);
    let staged = 0;
    for (const item of schedule.trips) if (siteTripRuns(item, day)) for (const at of item.plan.setDowns) if (seconds >= day * SITE_DAY + item.start + at) staged++;
    out.staged = Math.min(staged, schedule.stageSlots);
  }
}

export const BLENDER_ACTORS: readonly BlenderActor[] = [...V13_ACTORS, ...V15_ACTORS, ...V16_ACTORS];

const REPORTED_ONLY: ReadonlySet<BlenderActor["role"]> = new Set(["semi", "construction", "crew", "visit"]);
/** Pure playhead choreography; reduced motion freezes a representative composed frame. */
export function blenderActorPose(actor: BlenderActor, at: number, reduced: boolean, forecast: boolean, out: BlenderActorPose): BlenderActorPose {
  resetPose(out);
  // V15: the forecast keeps generic site life; only the reported, dated illustrations (the May 2026
  // delivery and the construction machinery and crew) never appear in it.
  if (forecast && REPORTED_ONLY.has(actor.role)) return out;
  const seconds = reduced ? 150 : activitySeconds(at), t = mod(seconds, BLENDER_TRAFFIC_CYCLE);
  const phase = constructionAt(at).phase;
  if (actor.phases && !actor.phases.includes(phase)) return out;
  if (actor.role === "site") sitePose(actor, seconds, out);
  else if (actor.role === "visit") { if (!reduced) visitPose(actor, seconds, out); }
  else if (actor.role === "commuter") commuter(t, out, commuterDelay(seconds - t, VISIT));
  else if (actor.role === "employee") employee(actor, t, out, commuterDelay(seconds - t, VISIT));
  else if (actor.role === "semi") { if (!reduced) semi(actor, seconds, out); }
  else if (actor.role === "loading") forklift(seconds, out, feedLoad);
  else if (actor.rig === "excavator") excavator(seconds, out, reduced);
  else if (actor.rig === "loader") loader(actor, seconds, out, reduced);
  else if (actor.role === "crew") crew(actor, seconds, BLENDER_ACTORS.indexOf(actor), out, reduced);
  out.moving = out.traveling && !reduced;
  if (reduced) { out.walk = 0; }
  return out;
}

export {
  LOT_SLOTS,
  VISIT,
  OPENING_DAY,
} from "../traffic/blenderActivityParking";

export { GAP_SLOTS } from "../actors/vehicles/blenderYardWork";

export { BRANCH_IN, BRANCH_TURN, BRANCH_OUT } from "../../world/site/layout/site/blenderSiteDeliveries";
