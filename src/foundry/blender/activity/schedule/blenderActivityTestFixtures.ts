import { FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";
import { dayTime } from "../../../operations/production/model";
import type { ConstructionPhase } from "../../../operations/construction/construction";
import { activitySeconds } from "../../../operations/playback/activity";
import {
blenderActivityAtSeconds,
blenderSiteObstacles,
blenderActorPose,
emptyBlenderPose,
type BlenderActor,
type BlenderActorPose,
} from "../motion/blenderActivity";
import type { GroundPoint } from "../../../procedural/terrain/layout/layout";

export function overlaps(a: readonly GroundPoint[], b: readonly GroundPoint[]) {
  if (a.length < 3 || b.length < 3) return false;
  for (const polygon of [a, b]) for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length], nx = -(q[1] - p[1]), nz = q[0] - p[0];
    const pa = a.map(([x, z]) => x * nx + z * nz), pb = b.map(([x, z]) => x * nx + z * nz);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}

export const BODY: Record<BlenderActor["rig"], [number, number, number]> = {
  sedan: [1.03, -2.37, 2.37], suv: [1.13, -2.96, 2.96], pickup: [1.13, -2.96, 2.96], semi: [1.5, -3.3, 3.62], forklift: [.58, -1.09, 2.3],
  loader: [1.28, -3.2, 3.91], excavator: [1.5, -3.0, 6.1], worker: [.3, -.3, .3],
};

export const TRAILER_BODY: [number, number, number] = [1.3, -13.72, .91];

export function box([half, rear, front]: [number, number, number], x: number, z: number, angle: number): GroundPoint[] {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[-half, rear], [half, rear], [half, front], [-half, front]].map(([dx, dz]) => [x + dx * c + dz * s, z - dx * s + dz * c]);
}

export const FORKLIFT_CHASSIS: [number, number, number] = [.58, -1.09, 1.2];

export function bodies(actor: BlenderActor, pose: BlenderActorPose, besideTrailer = false): GroundPoint[][] {
  const out = [box(besideTrailer && actor.rig === "forklift" ? FORKLIFT_CHASSIS : BODY[actor.rig], pose.x, pose.z, actor.rig === "excavator" ? pose.angle + pose.swing : pose.angle)];
  if (actor.rig === "semi") out.push(box(TRAILER_BODY, pose.trailer.x, pose.trailer.z, pose.trailer.angle));
  return out;
}

export const STATIC_IGNORED = /Roof|Gable|Trim|Foundation|Footing|Ground|Road|Terrain|Yard_Graded|BasinBank_DrainLine/i;

export const SITE_OBSTACLES = blenderSiteObstacles();

export const obstaclesFor = (phase: ConstructionPhase) => SITE_OBSTACLES.filter(obstacle => !STATIC_IGNORED.test(obstacle.name)
  && (obstacle.phase === "static" || (obstacle.phase === "temporary" && phase !== "preconstruction" && phase !== "commissioning")));

export const poseAt = (actor: BlenderActor, at: number) => blenderActorPose(actor, at, false, false, emptyBlenderPose());

const FIRST_SECOND = activitySeconds(dayTime(FOUNDRY_RANGE.start)), LAST_SECOND = activitySeconds(dayTime(FOUNDRY_RANGE.end));

export const sweep = (step: number) => Array.from({ length: Math.floor((LAST_SECOND - FIRST_SECOND) / step) }, (_, i) => blenderActivityAtSeconds(FIRST_SECOND + i * step));

export const clear = (phase: ConstructionPhase) => phase === "preconstruction" || phase === "commissioning";

export const blenderActivityAtSecondsInverse = (at: number) => (at - dayTime("2025-04-01")) / 86_400_000 * 20 / 30.4375;
