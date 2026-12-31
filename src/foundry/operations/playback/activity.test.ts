import { describe, expect, it } from "vitest";
import { ACTORS, ACTIVITY_EPOCH, actorPose, emptyPose, FACILITY_TRUCK_PATHS, PARKING_SLOTS, sampleTravel, travelPath } from "./activity";
import { dayTime, DAY_MS } from "../production/model";
import { plantFootprints } from "../../procedural/plant/plant";
import { groundHeight, lower, ROADS } from "../../procedural/terrain/layout/layout";
import { segmentDistance } from "../site";
import { CONSTRUCTION_WINDOWS } from "../construction/construction";
import { worksHeight } from "../construction/earthworks";

describe("deterministic industrial ambience", () => {
  it("reconstructs every actor after arbitrary seeks and freezes reduced motion", () => {
    for (const actor of ACTORS) {
      const time = dayTime("2025-10-15"), pose = actorPose(actor, time, false, false, emptyPose());
      actorPose(actor, dayTime("2026-07-01"), false, false, emptyPose());
      expect(actorPose(actor, time, false, false, emptyPose())).toEqual(pose);
      expect(actorPose(actor, time, true, false, emptyPose())).toEqual(actorPose(actor, time + DAY_MS, true, false, emptyPose()));
      expect(actorPose(actor, time, false, true, emptyPose()).visible).toBe(false);
    }
  });
  it("allows arrivals, stationary parked dwell and departures without synchronized loops", () => {
    const car = ACTORS[0], kinds = new Set<string>();
    for (let seconds = 0; seconds < 400; seconds++) {
      const pose = actorPose(car, ACTIVITY_EPOCH + seconds * DAY_MS * 30.4375 / 20, false, false, emptyPose());
      kinds.add(pose.visible ? pose.moving ? pose.loaded ? "departing" : "arriving" : "parked" : "offsite");
    }
    expect([...kinds].sort()).toEqual(["arriving", "departing", "offsite", "parked"]);
    expect(new Set(ACTORS.slice(0, 4).map(a => a.offset)).size).toBe(4);
  });
  it("walks employees only after parking and returns them before departure", () => {
    const pose = emptyPose(), carPose = emptyPose();
    for (const worker of ACTORS.filter(a => a.kind === "worker" && a.driver !== undefined)) for (let seconds = 0; seconds < 400; seconds++) {
      const at = ACTIVITY_EPOCH + seconds * DAY_MS * 30.4375 / 20;
      actorPose(worker, at, false, false, pose); actorPose(ACTORS[worker.driver!], at, false, false, carPose);
      if (pose.visible) { expect(carPose.visible, worker.id).toBe(true); expect(carPose.moving, worker.id).toBe(false); }
    }
  });
  it("keeps pedestrians outside the moving fleet's body envelopes", () => {
    const poses = ACTORS.map(emptyPose), failures: string[] = [];
    for (let step = 0; step < 4000; step++) {
      const time = ACTIVITY_EPOCH + step * DAY_MS / 6;
      ACTORS.forEach((actor, i) => actorPose(actor, time, false, false, poses[i]));
      for (let i = 0; i < ACTORS.length; i++) {
        if (ACTORS[i].kind !== "worker" || !poses[i].visible) continue;
        for (let j = 0; j < ACTORS.length; j++) {
          const vehicle = ACTORS[j], pose = poses[j];
          if (vehicle.kind === "worker" || !pose.visible) continue;
          const dx = poses[i].x - pose.x, dz = poses[i].z - pose.z, side = Math.abs(dx * Math.cos(pose.angle) - dz * Math.sin(pose.angle));
          const along = Math.abs(dx * Math.sin(pose.angle) + dz * Math.cos(pose.angle));
          const small = vehicle.kind === "car" || vehicle.kind === "pickup", compact = vehicle.kind === "loader" || vehicle.kind === "forklift";
          if (side < (small ? .83 : compact ? .75 : 1.15) + .2 && along < (small ? 2 : compact ? 1.7 : 3.5) + .2) failures.push(`${ACTORS[i].id} / ${vehicle.id}`);
        }
      }
    }
    expect([...new Set(failures)]).toEqual([]);
  });
  it("restricts construction machinery to its phase and mining machinery to documented activity", () => {
    for (const actor of ACTORS.filter(a => a.era)) {
      expect(actorPose(actor, dayTime("2025-04-01"), false, false, emptyPose()).visible).toBe(false);
      expect(actorPose(actor, dayTime("2027-01-01"), false, true, emptyPose()).visible).toBe(false);
      if (actor.era !== "mine") expect(actorPose(actor, dayTime("2026-06-01"), false, false, emptyPose()).visible).toBe(false);
      else expect(actorPose(actor, dayTime("2025-12-01"), false, false, emptyPose()).visible).toBe(false);
    }
  });
  it("shows working machinery within every construction phase, with transport booms folded on entry", () => {
    for (const era of Object.keys(CONSTRUCTION_WINDOWS) as (keyof typeof CONSTRUCTION_WINDOWS)[]) {
      const [start, end] = CONSTRUCTION_WINDOWS[era], fleet = ACTORS.filter(actor => actor.era === era && actor.kind !== "worker");
      let arriving = false, working = false;
      for (let time = start; time < end; time += DAY_MS / 2) for (const actor of fleet) {
        const pose = actorPose(actor, time, false, false, emptyPose());
        arriving ||= pose.visible && pose.traveling; working ||= pose.visible && !pose.traveling && pose.work > 0;
      }
      expect(arriving, `${era} arrival`).toBe(true); expect(working, `${era} work`).toBe(true);
    }
  });
});
describe("physical access paths", () => {
  it("connects every employee bay to the external road through the entrance and parking aisle", () => {
    for (const actor of ACTORS.slice(0, 4)) {
      expect(actor.path.points[0][1]).toBe(36); expect(PARKING_SLOTS).toContainEqual(actor.path.points.at(-1));
      expect(actor.path.points).toContainEqual(ROADS["access-east"].points[0]);
      expect(actor.path.points).toContainEqual(lower(18, 5.3));
    }
  });
  it("keeps vehicle swept bodies and pedestrian centers outside solid buildings", () => {
    const footprints = plantFootprints();
    const inside = (x: number, z: number) => footprints.find(p => {
      const dx = x - p.x, dz = z - p.z, c = Math.cos(p.ry), s = Math.sin(p.ry);
      return Math.abs(dx * c - dz * s) < p.w / 2 - .05 && Math.abs(dx * s + dz * c) < p.d / 2 - .05;
    });
    const paths = [...ACTORS.map(a => ({ id: a.id, path: a.path, worker: a.kind === "worker", foundation: a.era === "foundation", half: ["car", "pickup"].includes(a.kind) ? 2 : ["loader", "forklift"].includes(a.kind) ? 1.8 : 3.5 })),
      ...Object.entries(FACILITY_TRUCK_PATHS).map(([id, path]) => ({ id, path: travelPath(path), worker: false, foundation: false, half: 4.8 }))];
    const failures: string[] = [], pose = emptyPose();
    for (const { id, path, worker, half, foundation } of paths) for (let distance = 0; distance <= path.total; distance += .5) {
      sampleTravel(path, distance, pose);
      // The end of a pedestrian path is a doorway; nobody is rendered walking through its wall.
      if (worker && (distance > path.total - .4 || distance < .4)) continue;
      for (const side of worker ? [0] : [-.85, .85]) for (const along of worker ? [0] : [-half, 0, half]) {
        const x = pose.x + Math.cos(pose.angle) * side + Math.sin(pose.angle) * along, z = pose.z - Math.sin(pose.angle) * side + Math.cos(pose.angle) * along;
        const hit = inside(x, z);
        // The slab has no walls in the foundation phase; pour workers can stand on it.
        if (hit && !(foundation && hit.x === -13 && hit.z === -10)) { failures.push(`${id}: ${x.toFixed(1)},${z.toFixed(1)} in ${hit.x.toFixed(1)},${hit.z.toFixed(1)}`); break; }
      }
      if (failures.filter(f => f.startsWith(`${id}:`)).length > 2) break;
    }
    expect(failures).toEqual([]);
  });
  it("keeps the parking approach on graded roads with no hillside jumps", () => {
    const path = ACTORS[0].path, pose = emptyPose(); let previous: number | null = null;
    for (let distance = 0; distance < path.total; distance += .5) {
      sampleTravel(path, distance, pose); const y = groundHeight(pose.x, pose.z);
      if (previous !== null) expect(Math.abs(y - previous), `${pose.x},${pose.z}: ${previous} -> ${y}`).toBeLessThan(.9); previous = y;
      const clearance = Math.min(...Object.values(ROADS).flatMap(r => r.points.slice(1).map((b, i) => segmentDistance(pose.x, pose.z, r.points[i], b) - r.width / 2)));
      expect(clearance).toBeLessThan(5); // final bay maneuver is inside the parking surface
    }
  });
  it("keeps the machinery and haul routes on continuous ground", () => {
    const failures: string[] = [], pose = emptyPose();
    for (const actor of ACTORS.filter(a => a.kind !== "worker")) {
      let previous: number | null = null;
      for (let distance = 0; distance <= actor.path.total; distance += .5) {
        sampleTravel(actor.path, distance, pose); const y = worksHeight(pose.x, pose.z, true);
        if (previous !== null && Math.abs(y - previous) > .9) { failures.push(`${actor.id} at ${pose.x.toFixed(1)},${pose.z.toFixed(1)}: delta ${(y - previous).toFixed(2)}`); break; }
        previous = y;
      }
    }
    expect(failures).toEqual([]);
  });
});
