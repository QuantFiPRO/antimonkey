import { Vector3 } from "three";
import manifest from "../../../assets/thompson-falls-v13.manifest.json";
import { HERO_CAMERA } from "../blenderCamera";

/**
 * Controlled aerial orbit. Not free flight: the camera only moves between fixed azimuth
 * stations around the current focus, at the current zoom distance. Station 0 is the owner's
 * chosen photograph pose. Elsewhere the elevation rises just enough for the camera and its
 * sight line to clear the baked terrain (valley walls rise ~370 m within 800 m). Every
 * in-between frame uses the same clearance rule, so an orbit never cuts through a ridge.
 */
export const ORBIT = {
  stepDegrees: 45,
  durationMs: 1500,
  /** Above bare terrain: clears the ~25-30 m conifer canopy with margin. */
  cameraClearance: 55,
  /** Sight line over the camera's own half of the valley must clear the canopy too... */
  canopyClearance: 30,
  /** ...then only the ground as it descends to the facility floor. */
  sightClearance: 8,
  maxElevationDegrees: 48,
  elevationStepDegrees: 0.5,
} as const;
const DEG = Math.PI / 180;
const field = manifest.heightField;

/** Bilinear terrain height (glTF metres); -Infinity outside the baked field. */
export function orbitTerrainHeight(x: number, z: number): number {
  const fx = (x - field.originGltf[0]) / field.step, fz = (field.originGltf[1] - z) / field.step;
  if (fx < 0 || fz < 0 || fx > field.columns - 1 || fz > field.rows - 1) return -Infinity;
  const ix = Math.min(field.columns - 2, Math.floor(fx)), iz = Math.min(field.rows - 2, Math.floor(fz));
  const tx = fx - ix, tz = fz - iz, h = field.heights as (number | null)[][];
  const v = (r: number, c: number) => h[r][c] ?? -Infinity;
  return (v(iz, ix) * (1 - tx) + v(iz, ix + 1) * tx) * (1 - tz) + (v(iz + 1, ix) * (1 - tx) + v(iz + 1, ix + 1) * tx) * tz;
}

export interface OrbitFrame { target: Vector3; radius: number }
export interface OrbitPose { position: Vector3; azimuth: number; elevation: number }
/** Azimuth from +Z toward +X, elevation above the target's horizontal plane. */
export function spherical(position: Vector3, target: Vector3): { radius: number; azimuth: number; elevation: number } {
  const offset = position.clone().sub(target), radius = offset.length();
  return { radius, azimuth: Math.atan2(offset.x, offset.z), elevation: Math.asin(Math.max(-1, Math.min(1, offset.y / Math.max(radius, 1e-6)))) };
}
export function poseAt(frame: OrbitFrame, azimuth: number, elevation: number): Vector3 {
  const horizontal = Math.cos(elevation) * frame.radius;
  return new Vector3(frame.target.x + Math.sin(azimuth) * horizontal, frame.target.y + Math.sin(elevation) * frame.radius, frame.target.z + Math.cos(azimuth) * horizontal);
}
export function clearsTerrain(position: Vector3, target: Vector3): boolean {
  if (position.y - orbitTerrainHeight(position.x, position.z) < ORBIT.cameraClearance) return false;
  // The last stretch meets the facility floor by definition; test the approach above it.
  for (let i = 1; i <= 24; i++) {
    const t = i / 24 * 0.86, x = position.x + (target.x - position.x) * t, z = position.z + (target.z - position.z) * t;
    const y = position.y + (target.y - position.y) * t;
    if (y - orbitTerrainHeight(x, z) < (t < .5 ? ORBIT.canopyClearance : ORBIT.sightClearance)) return false;
  }
  return true;
}
/** Lowest elevation >= floor at which this azimuth clears the terrain. */
export function clearElevation(frame: OrbitFrame, azimuth: number, floor: number): number {
  const max = ORBIT.maxElevationDegrees * DEG;
  for (let elevation = floor; elevation <= max; elevation += ORBIT.elevationStepDegrees * DEG) {
    if (clearsTerrain(poseAt(frame, azimuth, elevation), frame.target)) return elevation;
  }
  return max;
}
export interface OrbitBase { azimuth: number; elevation: number }
/** The chosen photograph's spherical pose around its own target. */
export function photoOrbitBase(): OrbitBase {
  const { azimuth, elevation } = spherical(new Vector3(...HERO_CAMERA.position), new Vector3(...HERO_CAMERA.target));
  return { azimuth, elevation };
}
export function stationAzimuth(base: OrbitBase, index: number) { return base.azimuth + index * ORBIT.stepDegrees * DEG; }
/** Deterministic resting pose for a station. Station 0 keeps the photograph elevation exactly. */
export function stationPose(frame: OrbitFrame, base: OrbitBase, index: number): OrbitPose {
  const azimuth = stationAzimuth(base, index);
  // A full turn lands back on the photograph pose exactly, like station 0.
  const elevation = isPhotoStation(index) ? base.elevation : clearElevation(frame, azimuth, base.elevation);
  return { position: poseAt(frame, azimuth, elevation), azimuth, elevation };
}
export const easeOrbit = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export interface OrbitPlan { from: OrbitPose; to: OrbitPose; bump: number }
/**
 * Plan one transition when it starts. Elevation follows the eased blend between the two
 * stations plus a single smooth bump, sin(pi*e) * bump, sized so every sampled in-between
 * azimuth clears terrain and canopy. The bump is zero at both ends, so the camera never jumps
 * at a station (the photograph station itself sits below the clearance rule, by the owner's
 * choice), and no per-frame first-fit search can introduce discontinuities.
 */
export function planOrbit(frame: OrbitFrame, base: OrbitBase, from: OrbitPose, toIndex: number): OrbitPlan {
  const to = stationPose(frame, base, toIndex), floor = Math.min(from.elevation, to.elevation);
  let bump = 0;
  for (let i = 3; i <= 29; i++) {
    const e = i / 32, azimuth = from.azimuth + (to.azimuth - from.azimuth) * e, blended = from.elevation + (to.elevation - from.elevation) * e;
    const need = clearElevation(frame, azimuth, floor);
    if (need > blended) bump = Math.max(bump, (need - blended) / Math.sin(Math.PI * e));
  }
  return { from, to, bump };
}
/** In-between pose for a planned transition (frame = the live focus and zoom distance). */
export function orbitPlanPose(frame: OrbitFrame, plan: OrbitPlan, t: number): OrbitPose {
  const e = easeOrbit(t), azimuth = plan.from.azimuth + (plan.to.azimuth - plan.from.azimuth) * e;
  const elevation = plan.from.elevation + (plan.to.elevation - plan.from.elevation) * e + plan.bump * Math.sin(Math.PI * e);
  return { position: poseAt(frame, azimuth, elevation), azimuth, elevation };
}
/** Convenience for tests and one-off use: plan + pose in one call. */
export function orbitPoseBetween(frame: OrbitFrame, base: OrbitBase, from: OrbitPose, toIndex: number, t: number): OrbitPose {
  return t >= 1 ? stationPose(frame, base, toIndex) : orbitPlanPose(frame, planOrbit(frame, base, from, toIndex), t);
}
/** Whether an orbit index lands on the photograph station (any whole number of turns). */
export function isPhotoStation(index: number) { const stations = Math.round(360 / ORBIT.stepDegrees); return ((index % stations) + stations) % stations === 0; }
/**
 * Forward/back: the camera moves along its own sight line toward or away from the focus, one
 * step at a time. Forward stays on a line already known to be clear; back stops before the
 * slope behind the camera comes within `minHeight`. Never free flight. The distance follows a
 * critically damped spring (`stiffness` = omega squared; about a second to settle), so a step eases in
 * and out and repeated presses only move the destination instead of restarting from rest.
 */
export const DOLLY = { factor: .78, stiffness: 81, minHeight: 40, probe: 4 } as const;
/** One spring step toward `to`: returns the new radius and velocity (critically damped, no overshoot). */
export function dollySpring(radius: number, velocity: number, to: number, dtSeconds: number): { radius: number; velocity: number } {
  const acceleration = DOLLY.stiffness * (to - radius) - 2 * Math.sqrt(DOLLY.stiffness) * velocity;
  const next = velocity + acceleration * dtSeconds;
  return { radius: radius + next * dtSeconds, velocity: next };
}
/** Close enough to stop: within 0.05 % of the distance and slower than 0.4 % of it per second. */
export const dollySettled = (radius: number, velocity: number, to: number) => Math.abs(to - radius) < to * 5e-4 && Math.abs(velocity) < to * 4e-3;
export function dollyRadius(radius: number, direction: 1 | -1, min: number, max: number, position: Vector3, target: Vector3): number {
  const want = Math.min(max, Math.max(min, direction > 0 ? radius * DOLLY.factor : radius / DOLLY.factor));
  if (direction > 0 || want <= radius) return want;
  const away = position.clone().sub(target).normalize(), probe = new Vector3();
  for (let r = want; r > radius; r -= DOLLY.probe) {
    probe.copy(target).addScaledVector(away, r);
    if (probe.y - orbitTerrainHeight(probe.x, probe.z) >= DOLLY.minHeight) return r;
  }
  return radius;
}
/** Where north (-Z) points on a dial whose top is the view direction: degrees clockwise. */
export function northHeading(forward: Vector3): number {
  return Math.atan2(-forward.x, -forward.z) * 180 / Math.PI;
}
/** Photograph roll at station 0, world-up elsewhere, blended continuously in between. */
export function orbitUp(photoUp: Vector3, base: OrbitBase, azimuth: number): Vector3 {
  let delta = azimuth - base.azimuth;
  while (delta > Math.PI) delta -= 2 * Math.PI; while (delta < -Math.PI) delta += 2 * Math.PI;
  const away = Math.min(1, Math.abs(delta) / (ORBIT.stepDegrees * DEG));
  return photoUp.clone().lerp(new Vector3(0, 1, 0), away).normalize();
}
