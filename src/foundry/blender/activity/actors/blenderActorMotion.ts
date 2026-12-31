import { emptyPose,sampleTravel,type ActorPose,type TravelPath } from "../../../operations/playback/activity";
import type { ConstructionPhase } from "../../../operations/construction/construction";
import type { SiteSchedule } from "../schedule/blenderActivitySchedule";
import {
BLENDER_CAR_PATH,
BLENDER_WORKER_PATH,
BLENDER_SEMI_PATH,
BLENDER_LOADING_PATH,
STAGING_SLOTS,
INGOT_SLOTS,
BLENDER_LOADER_PATH,
BLENDER_PAD_WALKS,
blenderPathHeight,
} from "../traffic/blenderActivityPaths";

/** `suv` is the library pickup closed into a full-size SUV body (V17 visit vehicles). */
export type ActorRig = "sedan" | "suv" | "pickup" | "semi" | "forklift" | "loader" | "excavator" | "worker";
export interface BlenderActor {
  id: string; rig: ActorRig; path: TravelPath;
  role: "commuter" | "employee" | "semi" | "loading" | "construction" | "crew" | "site" | "visit";
  phases?: readonly ConstructionPhase[];
  /** V15 generic site life: whole trips scheduled on the illustrated site day (role "site"). */
  site?: SiteSchedule;
  /** Loads this actor sets down in yard slots; `count` names the pose field that says how many rest there. */
  stages?: readonly StageGroup[];
  /** Paint (linear-ish sRGB hex) for cloned vehicle paint. */
  paint?: string;
  /** Clothing for a worker rig (sRGB hex): a visitor's jacket replaces the hi-vis vest. */
  outfit?: WorkerOutfit;
  /** V17: this semi also carries a closed dry-van box over its flatbed, shown on van trips (pose `van`). */
  vanBody?: boolean;
  kind: "car" | "worker" | "transport" | "forklift" | "loader" | "excavator";
}
export interface YardSlot { x: number; z: number; angle: number }
/** `hat` recolours the hard hat (for a suited visitor it becomes the hair); `tie` dresses the rig in a suit. */
export interface WorkerOutfit { jacket: string; trousers: string; shirt?: string; hat?: string; shoes?: string; tie?: string }
export interface StageGroup { load: "bags" | "ingots"; slots: readonly YardSlot[]; count: "staged" | "stagedIngots" }
const BUILD: readonly ConstructionPhase[] = ["preparation"];
const CREW: readonly ConstructionPhase[] = ["foundation", "steel", "enclosure", "equipment"];
/** The V13 cast (reported choreography, retained). The V15 site life is appended below. */
export const V13_ACTORS: readonly BlenderActor[] = [
  { id: "v13-commuter", rig: "sedan", kind: "car", path: BLENDER_CAR_PATH, role: "commuter", paint: "#4f5b63" },
  { id: "v13-employee", rig: "worker", kind: "worker", path: BLENDER_WORKER_PATH, role: "employee" },
  { id: "v13-semi", rig: "semi", kind: "transport", path: BLENDER_SEMI_PATH, role: "semi", paint: "#e8e6df" },
  { id: "v13-forklift", rig: "forklift", kind: "forklift", path: BLENDER_LOADING_PATH, role: "loading", stages: [
    { load: "bags", slots: STAGING_SLOTS, count: "staged" }, { load: "ingots", slots: INGOT_SLOTS, count: "stagedIngots" },
  ] },
  { id: "v13-excavator", rig: "excavator", kind: "excavator", path: BLENDER_LOADER_PATH, role: "construction", phases: BUILD },
  { id: "v13-loader", rig: "loader", kind: "loader", path: BLENDER_LOADER_PATH, role: "construction", phases: ["preparation"] },
  { id: "v13-crew-1", rig: "worker", kind: "worker", path: BLENDER_PAD_WALKS[0], role: "crew", phases: CREW },
  { id: "v13-crew-2", rig: "worker", kind: "worker", path: BLENDER_PAD_WALKS[1], role: "crew", phases: CREW },
];

export interface BlenderActorPose extends ActorPose {
  y: number; pitch: number;
  /** Signed distance driven (metres): wheels turn by odometer / radius. */
  odometer: number;
  /** Front-wheel steer angle (radians), from path curvature. */
  steer: number;
  /** 0..1 fork height / loader arm / excavator cycle. */
  mast: number; arm: number; bucket: number; swing: number; boom: number; stick: number;
  /** Walk cycle phase in radians (workers). */
  walk: number;
  /** 0..1 gait amplitude: a walker eases into and out of each stride instead of sliding to a stop. */
  stride: number;
  cargo: "bags" | "ingots" | null;
  trailer: { x: number; y: number; z: number; angle: number; pitch: number };
  /** Feed bags resting in the staging slots (forklift pose). */
  staged: number;
  /** Ingot pallets waiting in their slots (forklift pose). */
  stagedIngots: number;
  /** V17 semi trailer deck: bit i set = a bag stack / an ingot pallet stands at DECK_STACKS[i]. */
  deckBags: number; deckIngots: number;
  /** V17: the dry-van box is on the trailer (the site semi's shipment trips). */
  van: boolean;
}
export const emptyBlenderPose = (): BlenderActorPose => ({ ...emptyPose(), y: 0, pitch: 0, odometer: 0, steer: 0, mast: 0, arm: 0, bucket: 0, swing: 0, boom: 0, stick: 0, walk: 0, stride: 0, cargo: null, trailer: { x: 0, y: 0, z: 0, angle: 0, pitch: 0 }, staged: 0, stagedIngots: 0, deckBags: 0, deckIngots: 0, van: false });

/** Commuter/crew cycle in activity seconds (~18 months of history at the 20 s/month pace). */
export const BLENDER_TRAFFIC_CYCLE = 360;
export const SPEED = { car: 4.8, reverse: 1.5, semi: 5, forklift: 1.6, walk: 1.3, loader: 2.2 } as const;
/** Wheelbases of the Blender actor library (ACTORS.md): sedan, tractor steer-to-tandem, forklift, loader. */
export const CAR_WHEELBASE = 2.72, TRACTOR_WHEELBASE = 4.4, FORKLIFT_WHEELBASE = 1.5, LOADER_WHEELBASE = 2.9;

/** Trapezoidal speed profile: distance covered after t of a T-second leg over D metres. */
export function legDistance(distance: number, duration: number, t: number, ramp = 2.4): number {
  if (t <= 0) return 0;
  if (t >= duration) return distance;
  const a = Math.min(ramp, duration / 3), v = distance / (duration - a);
  if (t < a) return .5 * v / a * t * t;
  if (t > duration - a) return distance - .5 * v / a * (duration - t) ** 2;
  return v * (t - a / 2);
}
/** Speed at t on the same trapezoidal leg (m/s). */
export function legSpeed(distance: number, duration: number, t: number, ramp = 2.4): number {
  if (t <= 0 || t >= duration) return 0;
  const a = Math.min(ramp, duration / 3), v = distance / (duration - a);
  if (t < a) return v * t / a;
  if (t > duration - a) return v * (duration - t) / a;
  return v;
}
/** Duration that a profile needs to reach `speed` cruising over `distance`. */
export const legTime = (distance: number, speed: number, ramp = 2.4) => distance / speed + Math.min(ramp, distance / speed);

const _rear = emptyPose(), _front = emptyPose();
/** Heading along the axle chord: both axles track the centreline, so the body yaws over a
 * wheelbase of travel through a junction instead of snapping at a polyline vertex. */
export function chordAngle(path: TravelPath, distance: number, wheelbase: number): number {
  const half = wheelbase / 2;
  let rear = Math.max(0, distance - half), front = Math.min(path.total, distance + half);
  if (front - rear < wheelbase * .5) { rear = Math.max(0, front - wheelbase); front = Math.min(path.total, rear + wheelbase); }
  sampleTravel(path, rear, _rear); sampleTravel(path, front, _front);
  return Math.atan2(_front.x - _rear.x, _front.z - _rear.z);
}
export const wrapAngle = (a: number) => { let v = a; while (v > Math.PI) v -= 2 * Math.PI; while (v < -Math.PI) v += 2 * Math.PI; return v; };
export function place(path: TravelPath, distance: number, out: BlenderActorPose, reverse: boolean, wheelbase = 3) {
  sampleTravel(path, distance, out, reverse);
  out.angle = chordAngle(path, distance, wheelbase) + (reverse ? Math.PI : 0);
  out.y = blenderPathHeight(path, distance) + .02;
  const rear = Math.max(0, distance - wheelbase / 2), front = Math.min(path.total, distance + wheelbase / 2);
  out.pitch = -Math.atan2(blenderPathHeight(path, front) - blenderPathHeight(path, rear), Math.max(.1, front - rear)) * (reverse ? -1 : 1);
  // Bicycle model: steer = atan(wheelbase x curvature), bounded like a real steering rack.
  const ahead = chordAngle(path, Math.min(path.total, distance + .75), wheelbase), behind = chordAngle(path, Math.max(0, distance - .75), wheelbase);
  out.steer = Math.max(-.6, Math.min(.6, Math.atan(wheelbase * wrapAngle(ahead - behind) / 1.5)));
}
export function resetPose(out: BlenderActorPose) {
  out.visible = false; out.moving = false; out.traveling = false; out.work = 0; out.loaded = false;
  out.mast = 0; out.arm = 0; out.bucket = 0; out.swing = 0; out.boom = 0; out.stick = 0; out.walk = 0; out.stride = 0; out.cargo = null; out.staged = 0; out.stagedIngots = 0; out.deckBags = 0; out.deckIngots = 0; out.van = false; out.steer = 0;
}

/** Walking legs ease in and out over half a second; stride follows speed. */
const WALK_RAMP = .5;
export function walkLeg(total: number, duration: number, t: number, out: BlenderActorPose) {
  const along = legDistance(total, duration, t, WALK_RAMP), cruise = total / (duration - Math.min(WALK_RAMP, duration / 3));
  out.stride = Math.min(1, legSpeed(total, duration, t, WALK_RAMP) / cruise);
  return along;
}
