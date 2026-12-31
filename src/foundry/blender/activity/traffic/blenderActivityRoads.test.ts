import { testRouteClearance } from "../../world/site/roads/tests/blenderRouteClearanceCases";
import { describe,expect,it } from "vitest";
import { REPORTED_THROUGH } from "../../../../shared/data/foundryLedger";
import { dayTime } from "../../../operations/production/model";
import { constructionAt,type ConstructionPhase } from "../../../operations/construction/construction";
import { type TravelPath } from "../../../operations/playback/activity";
import { segmentDistance } from "../../../operations/site";
import manifest from "../../../assets/thompson-falls-v13.manifest.json";
import {
BLENDER_ACTORS,
BLENDER_CAR_BACKOUT,
BLENDER_CAR_EXIT,
BLENDER_CAR_PATH,
BLENDER_LOADER_PATH,
BLENDER_LOADING_PATH,
BLENDER_PAD_WALKS,
BLENDER_PATH_HEIGHTS,
BLENDER_ROADS,
BLENDER_SEMI_PATH,
BLENDER_STAGING_PATH,
BLENDER_TRAFFIC_CYCLE,
BLENDER_WORKER_PATH,
BLENDER_CAR_TURN,
BLENDER_EXCAVATOR_SPOT,
BLENDER_SEMI_TURN,
DELIVERY,
blenderActivityAtSeconds,
blenderActorPose,
blenderGroundHeight,emptyBlenderPose,
legDistance,
type BlenderActorPose
} from "../motion/blenderActivity";
import { expansionWorldToLocal } from "../../scene/interior/blenderInterior";
import type { GroundPoint } from "../../../procedural/terrain/layout/layout";
import {
obstaclesFor,
sweep,
poseAt,
bodies,
overlaps,
blenderActivityAtSecondsInverse,
clear
} from "../schedule/blenderActivityTestFixtures";
import { testTimeout } from "../../../../shared/support/lib/testTimeout";

const ROAD_PATHS: readonly TravelPath[] = [BLENDER_CAR_PATH, BLENDER_CAR_BACKOUT, BLENDER_CAR_EXIT, BLENDER_SEMI_PATH];
/** Every V15 site-life path (actor paths and every leg of every scheduled trip). */
const SITE_PATHS: readonly TravelPath[] = [...new Set(BLENDER_ACTORS.filter(actor => actor.site).flatMap(actor => [actor.path, ...actor.site!.trips.flatMap(trip => trip.plan.legs.map(leg => leg.path))]))];
export const ALL_PATHS: readonly TravelPath[] = [...ROAD_PATHS, BLENDER_WORKER_PATH, BLENDER_LOADING_PATH, BLENDER_STAGING_PATH, BLENDER_LOADER_PATH, ...BLENDER_PAD_WALKS, ...SITE_PATHS];
describe("V13 road movement", () => {
  it("drives the exported V11 road centrelines, entering and leaving at the road ends", () => {
    for (const path of ROAD_PATHS) {
      for (const [x, z] of path.points) {
        const distance = Math.min(...BLENDER_ROADS.flatMap(road => road.points.slice(1).map((b, i) => segmentDistance(x, z, [road.points[i][0], road.points[i][2]], [b[0], b[2]]))));
        // Exactly on a centreline, except two explicit turning arcs: the commuter's turn-in
        // across the spur junction (inside the Rear_Service/spur surfaces) and the semi's 13 m
        // arc across the acute J2 junction apron (graded crane-corner yard; no trees within it).
        const carTurn = BLENDER_CAR_TURN.some(([tx, tz]) => tx === x && tz === z), semiTurn = BLENDER_SEMI_TURN.some(([tx, tz]) => tx === x && tz === z);
        expect(distance, `(${x},${z}) off authored road`).toBeLessThan(carTurn ? 1.9 : semiTurn ? 5.6 : .25);
      }
      for (let i = 1; i < path.points.length; i++) expect(Math.hypot(path.points[i][0] - path.points[i - 1][0], path.points[i][1] - path.points[i - 1][1])).toBeLessThan(3);
    }
    // The delivery semi uses the real through route: east entrance -> J1 ... J2 -> south-west entrance.
    const approach = BLENDER_ROADS.find(road => road.name === "Front_Approach")!.points[0], west = BLENDER_ROADS.find(road => road.name === "West_Access")!.points[0];
    expect(Math.hypot(BLENDER_SEMI_PATH.points[0][0] - approach[0], BLENDER_SEMI_PATH.points[0][1] - approach[2])).toBeLessThan(.01);
    expect(Math.hypot(BLENDER_SEMI_PATH.points.at(-1)![0] - west[0], BLENDER_SEMI_PATH.points.at(-1)![1] - west[2])).toBeLessThan(.01);
    // The commuter leaves by the road it came in on, after reversing out of the spur.
    expect(Math.hypot(BLENDER_CAR_EXIT.points.at(-1)![0] - approach[0], BLENDER_CAR_EXIT.points.at(-1)![1] - approach[2])).toBeLessThan(.01);
    expect(BLENDER_CAR_BACKOUT.points[0]).toEqual(BLENDER_CAR_PATH.points.at(-1));
    expect(BLENDER_CAR_EXIT.points[0]).toEqual(BLENDER_CAR_BACKOUT.points.at(-1));
  });
  it("samples finite exported ground and keeps every path within the ground grid", () => {
    const grid = manifest.groundGrid;
    for (const path of ALL_PATHS) for (const [x, z] of path.points) {
      expect(x).toBeGreaterThanOrEqual(grid.origin[0]); expect(z).toBeGreaterThanOrEqual(grid.origin[1]);
      expect(x).toBeLessThan(grid.origin[0] + grid.columns * grid.step); expect(z).toBeLessThan(grid.origin[1] + grid.rows * grid.step);
      expect(Number.isFinite(blenderGroundHeight(x, z))).toBe(true);
    }
  });
  it("uses exact sampled road elevations with continuous metre-scale slopes", () => {
    let maxGridDifference = 0;
    for (const path of ROAD_PATHS) {
      const heights = BLENDER_PATH_HEIGHTS.get(path)!;
      for (let i = 0; i < path.points.length; i++) {
        const [x, z] = path.points[i];
        const matching = BLENDER_ROADS.flatMap(road => road.points).filter(point => point[0] === x && point[2] === z);
        if (matching.length) expect(heights[i]).toBeCloseTo(Math.max(...matching.map(point => point[1])), 8);
        else { expect([...BLENDER_CAR_TURN, ...BLENDER_SEMI_TURN].some(([tx, tz]) => tx === x && tz === z)).toBe(true); expect(heights[i]).toBeCloseTo(blenderGroundHeight(x, z), 8); }
        if (x > -180 && x < 120 && z > -120 && z < 120) maxGridDifference = Math.max(maxGridDifference, Math.abs(heights[i] - blenderGroundHeight(x, z)));
        // V15's loop road follows the pad edge over ungraded bank (its 2 m samples sit on the terrain
        // grid), so its short dips may reach ~30 %; exporter road centrelines stay under 25 %.
        const exported = manifest.roads.some(road => road.points.some(point => point[0] === x && point[2] === z));
        if (i) expect(Math.abs(heights[i] - heights[i - 1]) / (path.lengths[i] - path.lengths[i - 1])).toBeLessThan(exported ? .25 : .32);
      }
    }
    expect(maxGridDifference).toBeLessThan(.15);
  });
  it("keeps every visible actor clear of the authored buildings and equipment of its date", () => {
    const sets = new Map<ConstructionPhase, ReturnType<typeof obstaclesFor>>();
    for (const at of sweep(.5)) {
      const phase = constructionAt(at).phase, obstacles = sets.get(phase) ?? sets.set(phase, obstaclesFor(phase)).get(phase)!;
      for (const actor of BLENDER_ACTORS) {
        const pose = poseAt(actor, at);
        if (!pose.visible) continue;
        const shapes = bodies(actor, pose), reach = actor.rig === "semi" ? 16 : 7;
        const hits = obstacles.filter(obstacle => {
          if (obstacle.bounds.min[1] > pose.y + (actor.rig === "worker" ? 1.9 : 3.4) || obstacle.bounds.max[1] < pose.y + .12) return false;
          // Cheap reject before the separating-axis test (V15 has ~3x the actors).
          if (obstacle.bounds.min[0] > pose.x + reach || obstacle.bounds.max[0] < pose.x - reach || obstacle.bounds.min[2] > pose.z + reach || obstacle.bounds.max[2] < pose.z - reach) return false;
          return shapes.some(body => overlaps(body, obstacle.footprint as GroundPoint[]));
        });
        expect(hits.map(hit => hit.name), `${phase} ${actor.id} at ${new Date(at).toISOString()} (${pose.x.toFixed(1)},${pose.z.toFixed(1)})`).toEqual([]);
      }
    }
  });
  it("keeps the delivery semi outside the completed expansion hall on the western exit", () => {
    for (const [x, z] of BLENDER_SEMI_PATH.points) {
      const [lx, , lz] = expansionWorldToLocal([x, 0, z]);
      expect(Math.max(Math.abs(lx) - 25.5, Math.abs(lz) - 18.25), `(${x.toFixed(1)},${z.toFixed(1)})`).toBeGreaterThan(1.3 + 1.5);
    }
  });
  it("keeps all visible actor bodies apart across the whole history", () => {
    for (const at of sweep(.25)) {
      const era = constructionAt(at).phase, second = new Date(at).toISOString();
      const actors = BLENDER_ACTORS.map(actor => ({ actor, pose: poseAt(actor, at) })).filter(item => item.pose.visible);
      for (let i = 0; i < actors.length; i++) for (let j = i + 1; j < actors.length; j++) {
        const a = actors[i], b = actors[j];
        // A rig with its trailer spans < 20 m from its root: farther apart cannot touch.
        if (Math.hypot(a.pose.x - b.pose.x, a.pose.z - b.pose.z) > 40) continue;
        const trailerWork = a.actor.rig === "semi" || b.actor.rig === "semi";
        const touching = bodies(a.actor, a.pose, trailerWork).some(p => bodies(b.actor, b.pose, trailerWork).some(q => overlaps(p, q)));
        expect(touching, `${era}: ${a.actor.id}/${b.actor.id} collide at ${second}s`).toBe(false);
      }
    }
  }, testTimeout(30_000));
  it("never flips a vehicle's heading: it turns, or it reverses", () => {
    for (const start of ["2025-06-01", "2026-07-20", "2027-09-01"]) for (const actor of BLENDER_ACTORS.filter(item => item.rig !== "worker" && item.rig !== "excavator")) {
      let previous: BlenderActorPose | null = null;
      const base = (dayTime(start) - dayTime("2025-04-01")) / 86_400_000 * 20 / 30.4375;
      for (let second = 0; second < BLENDER_TRAFFIC_CYCLE; second += .1) {
        const pose = poseAt(actor, blenderActivityAtSeconds(base + second));
        if (previous?.visible && pose.visible) {
          let turn = Math.abs(pose.angle - previous.angle) % (2 * Math.PI);
          if (turn > Math.PI) turn = 2 * Math.PI - turn;
          expect(turn, `${actor.id} heading jump at ${second.toFixed(1)}s`).toBeLessThan(.35);
          // Wheels roll with the ground covered: odometer change matches the distance moved.
          const moved = Math.hypot(pose.x - previous.x, pose.z - previous.z);
          if (actor.rig !== "forklift") expect(Math.abs(Math.abs(pose.odometer - previous.odometer) - moved), `${actor.id} wheel slip at ${second.toFixed(1)}s`).toBeLessThan(.12);
        }
        previous = pose;
      }
    }
  }, testTimeout(30_000));
  it("keeps the trailer behind its tractor from the moment the semi enters", () => {
    const semi = BLENDER_ACTORS.find(actor => actor.role === "semi")!;
    for (const at of sweep(.1)) {
      const pose = poseAt(semi, at);
      if (!pose.visible) continue;
      let yaw = Math.abs(pose.angle - pose.trailer.angle) % (2 * Math.PI);
      if (yaw > Math.PI) yaw = 2 * Math.PI - yaw;
      // With the 13 m J2 arc the rig peaks near 37°; a jackknife reads 90°+, a reversed trailer ~180°.
      expect(yaw, new Date(at).toISOString()).toBeLessThan(.9);
    }
  });
  it("brakes and accelerates instead of starting or stopping at full speed", () => {
    expect(legDistance(100, 25, 0)).toBe(0); expect(legDistance(100, 25, 25)).toBe(100);
    const early = legDistance(100, 25, .2) / .2, cruise = (legDistance(100, 25, 12.6) - legDistance(100, 25, 12.4)) / .2, late = (100 - legDistance(100, 25, 24.8)) / .2;
    expect(early).toBeLessThan(cruise * .2); expect(late).toBeLessThan(cruise * .2);
  });
  it("runs the delivery before the forecast and leaves west only once the crane no longer blocks J2", () => {
    const semi = BLENDER_ACTORS.find(actor => actor.role === "semi")!;
    let reported = 0, exiting = 0;
    for (const at of sweep(.25)) {
      const pose = blenderActorPose(semi, at, false, at > REPORTED_THROUGH, emptyBlenderPose());
      if (!pose.visible) continue;
      reported++;
      expect(at).toBeLessThanOrEqual(REPORTED_THROUGH);
      // West of the bay means on the way to J2 and West_Access: only in a clear phase.
      if (blenderActivityAtSecondsInverse(at) >= DELIVERY.leave) { exiting++; expect(clear(constructionAt(at).phase), new Date(at).toISOString()).toBe(true); }
    }
    expect(reported).toBeGreaterThan(400); expect(exiting).toBeGreaterThan(100);
    expect(DELIVERY.gone).toBeLessThan(blenderActivityAtSecondsInverse(REPORTED_THROUGH));
    expect(blenderActorPose(semi, dayTime("2026-05-13"), false, false, emptyBlenderPose()).visible).toBe(true);
    expect(blenderActorPose(semi, dayTime("2026-05-13"), true, false, emptyBlenderPose()).visible).toBe(false);
  });
  it("unloads feed bags and loads ingot pallets with the forklift, deck stacks and slots changing as the forks set down", () => {
    const semi = BLENDER_ACTORS.find(actor => actor.role === "semi")!, forklift = BLENDER_ACTORS.find(actor => actor.role === "loading")!;
    const samples = sweep(.25).filter(at => at <= REPORTED_THROUGH).map(at => ({ semi: poseAt(semi, at), fork: poseAt(forklift, at) }));
    const visible = samples.filter(s => s.semi.visible);
    // V17: discrete deck stacks replace the all-or-nothing cargo meshes: three bag stacks come off one by
    // one (bits 0b111 -> 0), then two ingot pallets go on one by one (0 -> 0b01 -> 0b11).
    expect(new Set(visible.map(s => s.semi.cargo))).toEqual(new Set([null]));
    expect(new Set(visible.map(s => s.semi.deckBags))).toEqual(new Set([0b111, 0b110, 0b100, 0]));
    expect(new Set(visible.map(s => s.semi.deckIngots))).toEqual(new Set([0, 0b01, 0b11]));
    const count = (bits: number) => (bits & 1) + (bits >> 1 & 1) + (bits >> 2 & 1);
    for (let i = 1; i < visible.length; i++) {
      expect(count(visible[i].semi.deckBags)).toBeLessThanOrEqual(count(visible[i - 1].semi.deckBags));
      expect(count(visible[i].semi.deckIngots)).toBeGreaterThanOrEqual(count(visible[i - 1].semi.deckIngots));
      // Every bag leaves the deck before the first pallet goes on it.
      expect(visible[i].semi.deckBags && visible[i].semi.deckIngots).toBe(0);
    }
    expect(Math.max(...samples.map(s => s.fork.mast))).toBeGreaterThan(.45);
    expect(new Set(samples.map(s => s.fork.staged))).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(samples.map(s => s.fork.stagedIngots))).toEqual(new Set([0, 1, 2]));
    expect(samples.some(s => s.fork.loaded && s.fork.cargo === "bags") && samples.some(s => s.fork.loaded && s.fork.cargo === "ingots")).toBe(true);
    expect(samples.every(s => !s.fork.loaded || s.semi.visible)).toBe(true);
    // Monotonic yard state: bags only accumulate, ingot pallets only leave.
    for (let i = 1; i < samples.length; i++) { expect(samples[i].fork.staged).toBeGreaterThanOrEqual(samples[i - 1].fork.staged); expect(samples[i].fork.stagedIngots).toBeLessThanOrEqual(samples[i - 1].fork.stagedIngots); }
  });
  it("walks workers with a gait phase instead of sliding, and keeps construction to its phases", () => {
    const employee = BLENDER_ACTORS.find(actor => actor.role === "employee")!;
    const walking = sweep(.25).map(at => poseAt(employee, at)).filter(pose => pose.visible && pose.traveling);
    expect(walking.length).toBeGreaterThan(20);
    expect(new Set(walking.map(pose => Math.sin(pose.walk).toFixed(1))).size).toBeGreaterThan(5);
    const excavator = BLENDER_ACTORS.find(actor => actor.rig === "excavator")!, loader = BLENDER_ACTORS.find(actor => actor.rig === "loader")!;
    expect(poseAt(excavator, dayTime("2025-07-01")).visible).toBe(true);
    expect(poseAt(loader, dayTime("2025-07-01")).visible).toBe(true);
    for (const date of ["2025-04-10", "2025-11-15", "2026-06-01"]) { expect(poseAt(excavator, dayTime(date)).visible).toBe(false); expect(poseAt(loader, dayTime(date)).visible).toBe(false); }
    const [ex, ez] = BLENDER_EXCAVATOR_SPOT, [lx, , lz] = expansionWorldToLocal([ex, 0, ez]);
    expect(Math.abs(lx)).toBeLessThan(25.5); expect(Math.abs(lz)).toBeLessThan(18.25);
  });
  it("reconstructs motion deterministically, keeps only generic life in a forecast and freezes under reduced motion", () => {
    // V15 owner requirement: the forecast keeps generic site life (commuters, walkers, yard
    // forklifts, the store loader, an occasional feed delivery). The reported, dated
    // illustrations (the May 2026 delivery, construction machinery and crew) never appear in it.
    for (const actor of BLENDER_ACTORS) for (const date of ["2025-07-01", "2025-10-15", "2025-11-15", "2026-03-01", "2026-05-14", "2026-08-01"]) {
      const at = dayTime(date), first = poseAt(actor, at);
      expect(poseAt(actor, at)).toEqual(first);
      if (["semi", "construction", "crew"].includes(actor.role)) expect(blenderActorPose(actor, at, false, true, emptyBlenderPose()).visible).toBe(false);
      else expect(blenderActorPose(actor, at, false, true, emptyBlenderPose())).toEqual(first);
      expect(blenderActorPose(actor, at, true, false, emptyBlenderPose()).moving).toBe(false);
      expect(blenderActorPose(actor, at, true, false, emptyBlenderPose())).toEqual(blenderActorPose(actor, at + 86_400_000 * 9, true, false, emptyBlenderPose()));
    }
  });
  it("reserves the narrow east roads so commuter and delivery semi never meet", () => {
    const car = BLENDER_ACTORS.find(actor => actor.role === "commuter")!, semi = BLENDER_ACTORS.find(actor => actor.role === "semi")!;
    for (const at of sweep(.25)) {
      const a = poseAt(car, at), b = poseAt(semi, at);
      if (a.visible && b.visible) {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(8);
        expect(Math.hypot(a.x - b.trailer.x, a.z - b.trailer.z)).toBeGreaterThan(8);
      }
    }
  });
  testRouteClearance(ALL_PATHS);
});
