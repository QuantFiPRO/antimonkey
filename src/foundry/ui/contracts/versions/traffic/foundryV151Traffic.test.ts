import { describe, expect, it } from "vitest";
import { REPORTED_THROUGH } from "../../../../../shared/data/foundryLedger";
import { activitySeconds } from "../../../../operations/playback/activity";
import {
  BLENDER_ACTORS, BLENDER_SEMI_PATH, DELIVERY, LOT_SLOTS, TRAILER, blenderActivityAtSeconds, blenderActorPose, blenderSiteObstacles, emptyBlenderPose, type BlenderActor,
  type BlenderActorPose,
} from "../../../../blender/activity/motion/blenderActivity";
import { SITE_LAYOUT, siteGroundHeight, siteRoads } from "../../../../blender/world/site/layout/blenderLayout";
import { NO_CUTAWAY, phaseVisible } from "../../../../blender/scene/blenderScene";
import { constructionAt } from "../../../../operations/construction/construction";
import { dayTime } from "../../../../operations/production/model";
import { testTimeout } from "../../../../../shared/support/lib/testTimeout";

type P = readonly [number, number];
/**
 * Body footprints of the Blender actor library (ACTORS.md bboxes; actors face +Z): half-width,
 * and the body's extent behind (negative) and ahead of the root.
 */
const RIGS: Record<string, { half: number; rear: number; front: number }> = {
  sedan: { half: 1.03, rear: -2.385, front: 2.345 }, pickup: { half: 1.13, rear: -3.06, front: 2.86 }, suv: { half: 1.13, rear: -3.06, front: 2.86 }, semi: { half: 1.5, rear: -3.49, front: 3.42 },
  forklift: { half: .58, rear: -1.09, front: 2.3 }, loader: { half: 1.275, rear: -3.04, front: 4.07 }, excavator: { half: 1.5, rear: -2.75, front: 6.28 },
};
const TRAILER_BODY = { half: 1.325, rear: -13.745, front: .93 };
/** V17: at the trailer the forks (1.1 m, at deck height) reach over the deck by design; what must stay
 * clear of the rig is the forklift's chassis and mast face (1.2 m ahead of its root). */
const FORKLIFT_CHASSIS = { ...RIGS.forklift, front: 1.2 };
function body(x: number, z: number, angle: number, r: { half: number; rear: number; front: number }): P[] {
  const fx = Math.sin(angle), fz = Math.cos(angle);
  return [[r.rear, -r.half], [r.front, -r.half], [r.front, r.half], [r.rear, r.half]].map(([l, w]) => [x + fx * l + fz * w, z + fz * l - fx * w] as const);
}
const segment = (p: P, a: P, b: P) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]); };
const inside = (p: P, poly: readonly P[]) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[j], [bx, bz] = poly[i]; if ((bz > p[1]) !== (az > p[1]) && p[0] < (ax - bx) * (p[1] - bz) / (az - bz) + bx) hit = !hit; } return hit; };
/** Gap between two footprints in metres; negative when they overlap. */
function gap(a: readonly P[], b: readonly P[]) {
  if (a.some(p => inside(p, b)) || b.some(p => inside(p, a))) return -1;
  let best = Infinity;
  for (const p of a) for (let i = 0; i < b.length; i++) best = Math.min(best, segment(p, b[i], b[(i + 1) % b.length]));
  for (const p of b) for (let i = 0; i < a.length; i++) best = Math.min(best, segment(p, a[i], a[(i + 1) % a.length]));
  return best;
}
const ring = (x: number, z: number, r: number): P[] => Array.from({ length: 16 }, (_, k) => [x + r * Math.cos(k * Math.PI / 8), z + r * Math.sin(k * Math.PI / 8)] as const);
const END = activitySeconds(dayTime("2028-09-30"));
const at = (seconds: number) => blenderActivityAtSeconds(seconds);
const pose = (actor: BlenderActor, seconds: number, out = emptyBlenderPose()) => blenderActorPose(actor, at(seconds), false, at(seconds) > REPORTED_THROUGH, out);
const byId = (id: string) => BLENDER_ACTORS.find(actor => actor.id === id)!;
const footprints = (actor: BlenderActor, p: BlenderActorPose) => actor.rig === "semi"
  ? [body(p.x, p.z, p.angle, RIGS.semi), body(p.trailer.x, p.trailer.z, p.trailer.angle, TRAILER_BODY)]
  : [body(p.x, p.z, p.angle, RIGS[actor.rig])];

/** Photographed service-line poles (wood pole ~0.3 m across). */
const POLES = SITE_LAYOUT.power.poles.map(pole => ({ name: `pole ${pole.id}`, shape: ring(pole.at[0], pole.at[1], .18) }));
/** Everything a vehicle body could strike near the ground: walls, foundations, footings, the silo,
 * tanks, bags, staged material and the yard equipment (roof overhangs and wall dressing excluded). */
const SOLIDS = blenderSiteObstacles()
  .filter(item => item.bounds.min[1] < siteGroundHeight((item.bounds.min[0] + item.bounds.max[0]) / 2, (item.bounds.min[2] + item.bounds.max[2]) / 2) + 2.2)
  .filter(item => !/^(Road_|Terrain_|Legacy_IndustrialYard|Visible_BasinBank)/.test(item.name) && !/_(Trim|Roof|Gables|PaleRoof)$|Vent|Louvers|Sign|Logo|Window|Opening|Door/.test(item.name))
  .map(item => ({ name: item.name, phase: item.phase, shape: item.footprint.map(([x, z]) => [x, z] as const) }))
  .concat(SITE_LAYOUT.equipment.filter(item => item.at).map(item => ({ name: `equipment ${item.id}`, phase: "static", shape: ring(item.at![0], item.at![2], item.radius ?? Math.max(item.size![0], item.size![2]) / 2) })));
const VEHICLES = BLENDER_ACTORS.filter(actor => RIGS[actor.rig]);

describe("V15.1 traffic clears the site", () => {
  it("parks the red pickup (and every car) clear of the photographed pole, throughout every trip", () => {
    const p3 = SITE_LAYOUT.power.poles.find(pole => pole.id === "P3")!;
    // The pole stands between bays 0 and 1, and the bays keep their nose-in row at the USAC gable.
    expect(LOT_SLOTS.every(([x]) => x === 45.2)).toBe(true);
    const north = LOT_SLOTS.filter(([, z]) => z < p3.at[1]), south = LOT_SLOTS.filter(([, z]) => z > p3.at[1]);
    expect(north.length).toBeGreaterThan(0); expect(south.length).toBeGreaterThan(0);
    for (const [, z] of LOT_SLOTS) expect(Math.abs(z - p3.at[1]) - RIGS.pickup.half - .18).toBeGreaterThan(1.2);
    const pole = ring(p3.at[0], p3.at[1], .18);
    for (const id of ["v15-car-a", "v15-car-b", "v15-car-c"]) {
      const car = byId(id);
      let closest = Infinity, samples = 0;
      for (let s = 0; s < 8 * 120; s += .05) {
        const p = pose(car, s);
        if (!p.visible) continue;
        samples++;
        closest = Math.min(closest, gap(body(p.x, p.z, p.angle, RIGS[car.rig]), pole));
      }
      expect(samples, id).toBeGreaterThan(2000);
      // Entering, parked, reversing out and leaving: always more than a metre of air.
      expect(closest, id).toBeGreaterThan(1);
    }
  }, testTimeout(60_000));
  it("keeps every vehicle body clear of poles, buildings, equipment, yard stock and parked vehicles, all timeline", () => {
    const worst = new Map<string, number>();
    const pool = BLENDER_ACTORS.map(() => emptyBlenderPose());
    for (let s = 0; s < END; s += .25) {
      const when = at(s), state = constructionAt(when), forecast = when > REPORTED_THROUGH;
      const solids = SOLIDS.filter(item => phaseVisible({ foundryPhase: item.phase } as never, state, NO_CUTAWAY));
      const drawn = VEHICLES.map(actor => { const p = blenderActorPose(actor, when, false, forecast, pool[BLENDER_ACTORS.indexOf(actor)]); return p.visible ? { actor, shapes: footprints(actor, p) } : null; }).filter(item => item !== null);
      for (const { actor, shapes } of drawn) for (const shape of shapes) {
        const [cx, cz] = shape.reduce(([x, z], p) => [x + p[0] / 4, z + p[1] / 4], [0, 0]);
        for (const pole of POLES) if (Math.hypot(pole.shape[0][0] - cx, pole.shape[0][1] - cz) < 25) {
          const key = `${actor.id}|pole`; worst.set(key, Math.min(worst.get(key) ?? Infinity, gap(shape, pole.shape)));
        }
        for (const item of solids) {
          // Forklifts work at the bag faces and pallets by design (forks stop 0.3 m short).
          if (actor.rig === "forklift" && /^Storage_/.test(item.name)) continue;
          if (Math.hypot(item.shape[0][0] - cx, item.shape[0][1] - cz) > 60) continue;
          const key = `${actor.id}|${item.name}`; worst.set(key, Math.min(worst.get(key) ?? Infinity, gap(shape, item.shape)));
        }
        for (const other of drawn) if (other.actor !== actor) for (const them of other.shapes) {
          const key = `${actor.id}|vehicle ${other.actor.id}`;
          const mine = actor.rig === "forklift" && other.actor.rig === "semi" ? body(pool[BLENDER_ACTORS.indexOf(actor)].x, pool[BLENDER_ACTORS.indexOf(actor)].z, pool[BLENDER_ACTORS.indexOf(actor)].angle, FORKLIFT_CHASSIS) : shape;
          const theirs = other.actor.rig === "forklift" && actor.rig === "semi" ? body(pool[BLENDER_ACTORS.indexOf(other.actor)].x, pool[BLENDER_ACTORS.indexOf(other.actor)].z, pool[BLENDER_ACTORS.indexOf(other.actor)].angle, FORKLIFT_CHASSIS) : them;
          worst.set(key, Math.min(worst.get(key) ?? Infinity, gap(mine, theirs)));
        }
      }
    }
    const failures: string[] = [];
    for (const [key, value] of worst) {
      // The yard forklift loads and unloads alongside the semi's trailer deck: its mast face stops a few
      // centimetres from the deck edge (V17 stacks stand on the deck, not at its edge).
      const limit = key.includes("|pole") ? .6 : /forklift\|vehicle v1[35]-(feed-)?semi|semi\|vehicle v13-forklift/.test(key) ? .03 : .3;
      if (value < limit) failures.push(`${key}: ${value.toFixed(2)} m (needs ${limit})`);
    }
    expect(failures).toEqual([]);
    expect(worst.size).toBeGreaterThan(200);
  }, testTimeout(300_000));
});

describe("V15.1 semi on the graded road", () => {
  /** Wheel contact points (actor frame: x right/left, z forward), tractor and trailer (kingpin frame). */
  const TRACTOR_WHEELS = [[1.02, 2.2], [-1.02, 2.2], [.93, -1.54], [-.93, -1.54], [.93, -2.86], [-.93, -2.86]] as const;
  const TRAILER_WHEELS = [[.93, -11.65], [-.93, -11.65], [.93, -12.87], [-.93, -12.87]] as const;
  /** World position of a body point (placeRoot: Euler(pitch, heading, 0, "YXZ")). */
  function point(x: number, y: number, z: number, heading: number, pitch: number, lx: number, ly: number, lz: number) {
    const yp = ly * Math.cos(pitch) - lz * Math.sin(pitch), zp = ly * Math.sin(pitch) + lz * Math.cos(pitch);
    return [x + lx * Math.cos(heading) + zp * Math.sin(heading), y + yp, z - lx * Math.sin(heading) + zp * Math.cos(heading)] as const;
  }
  /** Behind the east entrance the rig is still arriving from off the map (V13: the trailer is
   * extrapolated straight back, into the hillside the road enters from); only drawn road counts. */
  const [start, next] = BLENDER_SEMI_PATH.points;
  const offMap = (x: number, z: number) => (x - start[0]) * (next[0] - start[0]) + (z - start[1]) * (next[1] - start[1]) < 0;
  function trips(actor: BlenderActor) {
    const windows: [number, number][] = [];
    let start: number | null = null;
    for (let s = 0; s < END; s += .5) { const visible = pose(actor, s).visible; if (visible && start === null) start = s; if (!visible && start !== null) { windows.push([start, s]); start = null; } }
    return windows;
  }
  it("puts every tractor and trailer wheel on the road surface through arrival, bay and departure", () => {
    let checked = 0;
    for (const actor of [byId("v13-semi"), byId("v15-feed-semi")]) for (const [from, to] of trips(actor).slice(0, 2)) for (let s = from; s < to; s += .1) {
      const p = pose(actor, s);
      if (!p.visible) continue;
      for (const [lx, lz] of TRACTOR_WHEELS) {
        const [x, y, z] = point(p.x, p.y, p.z, p.angle, p.pitch, lx, 0, lz);
        expect(Math.abs(y - siteGroundHeight(x, z)), `${actor.id} tractor wheel (${lx}, ${lz}) at ${s.toFixed(1)} s (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeLessThan(.15);
      }
      for (const [lx, lz] of TRAILER_WHEELS) {
        const [x, y, z] = point(p.trailer.x, p.trailer.y, p.trailer.z, p.trailer.angle, p.trailer.pitch, lx, -TRAILER.kingpinHeight, lz);
        if (offMap(x, z)) continue;
        expect(Math.abs(y - siteGroundHeight(x, z)), `${actor.id} trailer wheel (${lx}, ${lz}) at ${s.toFixed(1)} s (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeLessThan(.2);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(1500);
  }, testTimeout(120_000));
  it("articulates believably, keeps the trailer on the road and changes grade smoothly", () => {
    const lanes = new Set(SITE_LAYOUT.lanes.map(lane => lane.name));
    const roads = siteRoads().map(road => ({ lane: lanes.has(road.name), half: road.width / 2, points: road.points.map(([x, , z]) => [x, z] as const) }));
    /** Metres beyond the nearest road edge, and whether that road is a V15 lane (the graded perimeter and yard roads). */
    const offRoad = (x: number, z: number) => roads.map(road => { let best = Infinity; for (let i = 1; i < road.points.length; i++) best = Math.min(best, segment([x, z], road.points[i - 1], road.points[i])); return { off: best - road.half, lane: road.lane }; }).reduce((a, b) => b.off < a.off ? b : a);
    /** On the V15 lanes the trailer tracks inside the road; at J2 (exported roads meeting at 110°, filleted
     * at 13 m since V13 so the rig never jackknifes) the whole rig crosses the junction's open corner. */
    const allowed = (hit: { off: number; lane: boolean }) => hit.lane ? .5 : 3;
    for (const actor of [byId("v13-semi"), byId("v15-feed-semi")]) for (const [from, to] of trips(actor).slice(0, 2)) {
      let last: BlenderActorPose | null = null;
      for (let s = from; s < to; s += .1) {
        const p = pose(actor, s);
        if (!p.visible) continue;
        let yaw = Math.abs(p.angle - p.trailer.angle) % (2 * Math.PI);
        if (yaw > Math.PI) yaw = 2 * Math.PI - yaw;
        expect(yaw, `${actor.id} jackknife at ${s.toFixed(1)} s`).toBeLessThan(.9);
        // The trailer's axle and its body's midpoint stay on the road (or, at J2, the corner it crosses).
        const ax = p.trailer.x - Math.sin(p.trailer.angle) * TRAILER.axle, az = p.trailer.z - Math.cos(p.trailer.angle) * TRAILER.axle;
        const mx = p.trailer.x - Math.sin(p.trailer.angle) * TRAILER.axle / 2, mz = p.trailer.z - Math.cos(p.trailer.angle) * TRAILER.axle / 2;
        for (const [x, z, part] of [[ax, az, "axle"], [mx, mz, "middle"]] as const) {
          if (offMap(x, z)) continue;
          const hit = offRoad(x, z);
          expect(hit.off, `${actor.id} trailer ${part} off the road at ${s.toFixed(1)} s (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeLessThan(allowed(hit));
        }
        if (last?.visible) {
          expect(Math.abs(p.y - last.y), `${actor.id} height step at ${s.toFixed(1)} s`).toBeLessThan(.06);
          expect(Math.abs(p.pitch - last.pitch), `${actor.id} pitch step at ${s.toFixed(1)} s`).toBeLessThan(.02);
          expect(Math.abs(p.trailer.pitch - last.trailer.pitch), `${actor.id} trailer pitch step at ${s.toFixed(1)} s`).toBeLessThan(.02);
        }
        last = { ...p, trailer: { ...p.trailer } };
      }
    }
    // The illustrated delivery still runs inside the reported period.
    expect(DELIVERY.gone).toBeLessThan(activitySeconds(REPORTED_THROUGH));
  }, testTimeout(120_000));
});
