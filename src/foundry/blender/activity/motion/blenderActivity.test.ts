import { sweep } from "../schedule/blenderActivityTestFixtures";
import { describe,expect,it } from "vitest";
import { FOUNDRY_LEDGER } from "../../../../shared/data/foundryLedger";
import { dayTime,reconstruct } from "../../../operations/production/model";
import { constructionAt } from "../../../operations/construction/construction";
import { routeParcel,routeProgress,ROUTES,stagePath } from "../../../operations/playback/routes/routes";
import {
BLENDER_ACTORS,blenderActorPose,
cycleCurve,
emptyBlenderPose,
EXCAVATOR_CYCLE,
legSpeed
} from "./blenderActivity";
import {
BLENDER_EXPANSION_FRAME,
BLENDER_PROCESS_ROUTES,
blenderFurnacePosition,
blenderIllustratedHeat,
blenderInteriorParts,
expansionLocalToWorld,
expansionWorldToLocal,
} from "../../scene/interior/blenderInterior";

/** SAT detects crossed thin obstacles as well as corner containment. */

/** Body envelopes (half width, rear, front) about each rig's root, from actors-v13-report.json. */



/** V17: beside a trailer only the forklift's chassis and mast face count (its forks reach over the deck). */


/** The basin-bank drain line study lies flush on the bank under the V15 loop road (blenderLayout.ts),
 * so vehicles drive over it like any culvert; the rest are roofs, trims and ground surfaces. */

/** V15: obstacles where the site layout puts them (hidden ones dropped, moved ones moved). */



/** One traffic cycle spans ~15 months of history, so sweeps cover the whole playback range
 * (August 15, 2024 - September 30, 2028, V16) in activity seconds, pacing included, and evaluate the
 * construction phase per sample. */





describe("V13 activity coordinate contract", () => {
  it("initializes only the reusable interior and a bounded actor pool", () => {
    const at = dayTime("2026-05-14"), state = reconstruct(at, FOUNDRY_LEDGER), construction = constructionAt(at);
    const start = performance.now(), parts = blenderInteriorParts(state, construction), interiorMs = performance.now() - start;
    const pool = BLENDER_ACTORS.map(() => emptyBlenderPose()), poseStart = performance.now();
    for (let frame = 0; frame < 1000; frame++) BLENDER_ACTORS.forEach((actor, i) => blenderActorPose(actor, at + frame * 1000, false, false, pool[i]));
    const poseMs = performance.now() - poseStart;
    // V15 adds generic site life; the pool stays bounded (owner target: about two dozen at most). V16
    // adds the eight-actor DoD visit cast, drawn only inside its documented week.
    expect(parts.length).toBeLessThan(300); expect(pool.length).toBeLessThanOrEqual(24 + 8);
    expect(BLENDER_ACTORS.filter(actor => actor.role !== "visit").length).toBeLessThanOrEqual(24);
    process.stdout.write(`V13 CPU: ${parts.length} interior parts ${interiorMs.toFixed(3)}ms; 1000 actor-pool evaluations ${poseMs.toFixed(3)}ms. Node-only, excludes rendering/GPU.\n`);
  });
  it("uses the already corrected V11 metre frame once", () => {
    expect(expansionLocalToWorld([0, 0, 0])).toEqual([-100.9, 3.8, 5.8]);
    expect(BLENDER_EXPANSION_FRAME.yaw * 180 / Math.PI).toBeCloseTo(-52.3);
    const point = [14, 4, -12] as const;
    const roundtrip = expansionWorldToLocal(expansionLocalToWorld(point));
    roundtrip.forEach((value, i) => expect(value).toBeCloseTo(point[i], 10));
    expect(blenderFurnacePosition("absent")).toBeNull();
  });
  it("keeps all nine furnace centres and all equipment inside the corrected pad", () => {
    for (let i = 1; i <= 9; i++) {
      const local = expansionWorldToLocal(blenderFurnacePosition(`F${i}`)!);
      expect(Math.abs(local[0]) + 2.5).toBeLessThan(25.5);
      expect(Math.abs(local[2]) + 2.5).toBeLessThan(18.25);
    }
    const at = dayTime("2026-05-14"), parts = blenderInteriorParts(reconstruct(at, FOUNDRY_LEDGER), constructionAt(at));
    expect(parts.filter(part => part.shape === "octagon" && part.zone === "smelting")).toHaveLength(9);
    expect(parts.some(part => part.zone === "legacy" && part.shape === "octagon")).toBe(true);
    for (const part of parts.filter(part => part.group === "install")) {
      const [x, , z] = expansionWorldToLocal([part.x, part.y, part.z]);
      expect(Math.abs(x)).toBeLessThan(25.5); expect(Math.abs(z)).toBeLessThan(18.25);
    }
  });
  it("preserves equipment installation and exact historical seeks", () => {
    const counts = ["2025-04-01", "2025-12-20", "2026-04-15", "2026-05-14"].map(date => {
      const at = dayTime(date), state = reconstruct(at, FOUNDRY_LEDGER), construction = constructionAt(at);
      const parts = blenderInteriorParts(state, construction);
      expect(blenderInteriorParts(state, construction)).toEqual(parts);
      return parts.filter(part => part.shape === "octagon" && part.zone === "smelting").length;
    });
    expect(counts[0]).toBe(0); expect(counts[1]).toBe(0); expect(counts[2]).toBeGreaterThan(0); expect(counts[2]).toBeLessThan(9); expect(counts[3]).toBe(9);
  });
});

describe("V13 evidence-preserving material routes", () => {
  it("changes geographical paths without changing the ledger or process semantics", () => {
    for (const id of ["purchased", "bolivia", "stibnite"] as const) {
      expect(BLENDER_PROCESS_ROUTES[id].evidence).toEqual(ROUTES[id].evidence);
      expect(BLENDER_PROCESS_ROUTES[id].stages.map(stage => [stage.id, stage.activatedBy, stage.form, stage.dwellForm, stage.certainty])).toEqual(ROUTES[id].stages.map(stage => [stage.id, stage.activatedBy, stage.form, stage.dwellForm, stage.certainty]));
      expect(routeProgress(BLENDER_PROCESS_ROUTES[id], dayTime("2026-09-30"), FOUNDRY_LEDGER)).toEqual(routeProgress(ROUTES[id], dayTime("2026-09-30"), FOUNDRY_LEDGER));
    }
    expect(BLENDER_PROCESS_ROUTES.stibnite).toBe(ROUTES.stibnite);
    for (const id of ["purchased", "bolivia"] as const) for (const legacy of [false, true]) {
      const route = BLENDER_PROCESS_ROUTES[id];
      for (const stage of route.stages) expect(stagePath(stage, legacy).points.length).toBeGreaterThan(1);
      expect(routeParcel(route, dayTime("2026-09-30"), 0, 8, route.stages.length, legacy)).not.toBeNull();
    }
  });
  it("keeps heat illustrative, gated to one reachable vessel and never the forecast", () => {
    const progress = routeProgress(ROUTES.purchased, dayTime("2026-09-30"), FOUNDRY_LEDGER);
    expect(blenderIllustratedHeat("purchased", progress, false, true, false)).toEqual(blenderFurnacePosition("F4"));
    expect(blenderIllustratedHeat("purchased", progress, false, false, false)).toBeNull();
    expect(blenderIllustratedHeat("purchased", progress, false, true, true)).toBeNull();
    expect(blenderIllustratedHeat("purchased", { ...progress, reachable: 3 }, false, true, false)).toBeNull();
    expect(blenderIllustratedHeat("stibnite", progress, false, true, false)).toBeNull();
  });
});

describe("V14 motion quality", () => {
  it("moves the excavator through smooth, closed cycles: no pose jumps within a cycle or at its wrap", () => {
    const excavatorActor = BLENDER_ACTORS.find(actor => actor.rig === "excavator")!;
    const base = dayTime("2025-07-01");
    let previous = blenderActorPose(excavatorActor, base, false, false, emptyBlenderPose());
    let worst = 0;
    // 40 ms steps of history time at 1x (one activity second is 1.52 days of history).
    const step = 86_400_000 * 30.4375 / 20 * .04;
    for (let i = 1; i < 16 / .04 * 2; i++) {
      const pose = blenderActorPose(excavatorActor, base + i * step, false, false, emptyBlenderPose());
      for (const key of ["boom", "stick", "bucket", "swing"] as const) worst = Math.max(worst, Math.abs(pose[key] - previous[key]));
      previous = pose;
    }
    // V13's piecewise lines jumped by up to 0.2 (stick) in one frame; eased motion moves a few hundredths.
    expect(worst).toBeLessThan(.06);
    for (const curve of Object.values(EXCAVATOR_CYCLE)) {
      expect(cycleCurve(curve, 0)).toBeCloseTo(cycleCurve(curve, 1 - 1e-9), 5);
      for (const [phase, value] of curve) expect(cycleCurve(curve, phase)).toBeCloseTo(value, 9);
      // Monotone between keys: never beyond the keyframe range.
      const values = curve.map(([, value]) => value);
      for (let k = 0; k < 1; k += .01) { const v = cycleCurve(curve, k); expect(v).toBeGreaterThanOrEqual(Math.min(...values) - 1e-9); expect(v).toBeLessThanOrEqual(Math.max(...values) + 1e-9); }
    }
  });
  it("eases walkers into and out of every stride instead of sliding at full speed", () => {
    expect(legSpeed(10, 8, 0, .5)).toBe(0); expect(legSpeed(10, 8, 8, .5)).toBe(0);
    expect(legSpeed(10, 8, .25, .5)).toBeCloseTo(legSpeed(10, 8, 4, .5) / 2, 6);
    const employeeActor = BLENDER_ACTORS.find(actor => actor.role === "employee")!;
    const strides = sweep(.02).map(at => blenderActorPose(employeeActor, at, false, false, emptyBlenderPose())).filter(pose => pose.visible).map(pose => pose.stride);
    expect(Math.max(...strides)).toBeCloseTo(1, 2);
    expect(strides.some(value => value > 0 && value < .5)).toBe(true);
  });
});
