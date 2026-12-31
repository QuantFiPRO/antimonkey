import { describe, expect, it } from "vitest";
import { FOUNDRY_LEDGER } from "../../../../shared/data/foundryLedger";
import { DAY_MS, dayTime } from "../../production/model";
import { FoundryClock } from "../clock/playback";
import { TRUCK_PATHS, ZONES, type GroundPoint } from "../../../procedural/terrain/layout/layout";
import { ACTIVITY_EPOCH, travelPath } from "../activity";
import { CYCLE_DAYS, ROUTES, ROUTE_ORDER, dlaDispatchAvailable, stibniteMiningSeason, leadStage, routeParcel, routeProgress, stagePath, truckPose } from "./routes";

const progressAt = (route: keyof typeof ROUTES, date: string) => routeProgress(ROUTES[route], dayTime(date), FOUNDRY_LEDGER);
/** Every state one parcel passes through across a full illustrative cycle. */
function sweep(route: keyof typeof ROUTES, reachable: number, legacy = false) {
  const visits: { stage: number; form: string; held: boolean }[] = [];
  for (let step = 0; step < 2400; step++) {
    const parcel = routeParcel(ROUTES[route], step / 2400 * CYCLE_DAYS * DAY_MS, 0, 1, reachable, legacy);
    if (parcel) visits.push({ stage: parcel.stage, form: parcel.form, held: parcel.held });
  }
  return visits;
}
const last = <T,>(values: readonly T[]) => values[values.length - 1];
const ordered = <T,>(values: T[]) => values.filter((value, i) => i === 0 || values[i - 1] !== value);
const inside = ([x, z]: GroundPoint, zone: keyof typeof ZONES) => {
  const { center, size } = ZONES[zone];
  return Math.abs(x - center[0]) <= size[0] / 2 && Math.abs(z - center[1]) <= size[1] / 2;
};

describe("route definitions", () => {
  it("tie every stage and route to real ledger events", () => {
    const ids = new Set(FOUNDRY_LEDGER.map(event => event.id));
    for (const id of ROUTE_ORDER) {
      for (const evidence of ROUTES[id].evidence) expect(ids.has(evidence), `${id}: ${evidence}`).toBe(true);
      for (const stage of ROUTES[id].stages) expect(ids.has(stage.activatedBy), `${id}.${stage.id}`).toBe(true);
    }
  });
  it("draw each stage from where the previous one ended, in both plant eras", () => {
    for (const id of ROUTE_ORDER) for (const legacy of [false, true]) {
      const stages = ROUTES[id].stages;
      for (let i = 1; i < stages.length; i++) {
        const previous = stagePath(stages[i - 1], legacy).points, next = stagePath(stages[i], legacy).points;
        expect(next[0], `${id} ${stages[i].id} legacy=${legacy}`).toEqual(previous[previous.length - 1]);
      }
    }
  });
  it("keeps the three routes physically distinct", () => {
    const points = (id: keyof typeof ROUTES) => ROUTES[id].stages.flatMap(stage => stage.path.points);
    // Metallic flake needs no ore preparation and borrows a different vessel.
    expect(points("bolivia").some(point => inside(point, "preparation"))).toBe(false);
    expect(points("purchased").some(point => inside(point, "preparation"))).toBe(true);
    expect(last(ROUTES.bolivia.stages.find(stage => stage.id === "furnace")!.path.points)).not.toEqual(last(ROUTES.purchased.stages.find(stage => stage.id === "smelting")!.path.points));
    expect(points("bolivia").some(point => inside(point, "flake-store"))).toBe(true);
    // Radersburg is off-site: no stage of the ore route happens at Thompson Falls.
    expect(ROUTES.stibnite.scene).toBe("off-site");
    expect(ROUTES.stibnite.stages.every(stage => stage.site !== "thompson-falls")).toBe(true);
  });
  it("never claims a Bolivian product form or a Radersburg destination split", () => {
    expect(ROUTES.bolivia.stages.some(stage => [stage.form, stage.switchForm, stage.dwellForm].includes("ingot"))).toBe(false);
    expect(ROUTES.bolivia.destinations.every(destination => destination.certainty === "unknown")).toBe(true);
    expect(ROUTES.stibnite.allocation).toBeNull();
    expect(ROUTES.stibnite.destinations.map(destination => destination.certainty)).toEqual(["unknown", "unknown"]);
    expect(last(ROUTES.stibnite.stages).certainty).toBe("unknown");
    expect(ROUTES.purchased.stages.every(stage => stage.certainty === "illustrative")).toBe(true);
  });
});
describe("route-specific stage transitions", () => {
  it("moves purchased feed through all seven stages and transforms it in order", () => {
    const visits = sweep("purchased", 7);
    expect(ordered(visits.map(visit => visit.stage))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(ordered(visits.map(visit => visit.form))).toEqual(["purchased-feed", "molten", "ingot"]);
    expect(visits.some(visit => visit.held)).toBe(false);
  });
  it("uses the legacy vessel before the expansion furnaces are installed", () => {
    const smelt = (legacy: boolean) => last(stagePath(ROUTES.purchased.stages[3], legacy).points);
    expect(inside(smelt(true), "legacy")).toBe(true);
    expect(inside(smelt(false), "smelting")).toBe(true);
    expect(ordered(sweep("purchased", 7, true).map(visit => visit.stage))).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it("routes Bolivian flake from storage to a furnace and an undisclosed product", () => {
    const visits = sweep("bolivia", 5);
    expect(ordered(visits.map(visit => visit.stage))).toEqual([0, 1, 2, 3, 4]);
    expect(ordered(visits.map(visit => visit.form))).toEqual(["metal-flake", "molten", "product-undisclosed"]);
    // The final stage is unknown, so finished parcels park rather than inventing a dispatch.
    expect(visits.some(visit => visit.held && visit.stage === 4)).toBe(true);
  });
  it("keeps the haul and flotation closed before the filed operating update", () => {
    const before = sweep("stibnite", progressAt("stibnite", "2026-08-16").reachable);
    expect(Math.max(...before.map(visit => visit.stage))).toBe(0);
    expect(new Set(before.map(visit => visit.form))).toEqual(new Set(["stibnite-ore"]));
  });
  it("stops concentrate at the fork because the destination split is undisclosed", () => {
    const after = sweep("stibnite", progressAt("stibnite", "2026-09-30").reachable);
    expect(ordered(after.map(visit => visit.stage))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Math.max(...after.map(visit => visit.stage))).toBe(ROUTES.stibnite.stages.length - 1);
    expect(after.filter(visit => visit.held).every(visit => visit.stage === 5)).toBe(true);
    const fork = last(ROUTES.stibnite.stages[5].path.points);
    for (let i = 0; i < 40; i++) {
      const parcel = routeParcel(ROUTES.stibnite, i * 0.7 * DAY_MS, i % 8, 8, 6)!;
      expect(parcel.x).toBeLessThanOrEqual(fork[0] + 1.2);
    }
  });
  it("produces visual tokens with no mass, value or rate", () => {
    const parcel = routeParcel(ROUTES.purchased, 1000, 0, 10, 7)!;
    for (const field of ["mass", "value", "revenue", "rate", "tons"]) expect(parcel).not.toHaveProperty(field);
    expect(routeParcel(ROUTES.purchased, 1000, 0, 10, 0)).toBeNull();
    expect(routeParcel(ROUTES.purchased, 1000, 0, 0, 7)).toBeNull();
  });
});
describe("historical activation boundaries", () => {
  it("documents purchased feed from the opening state", () => {
    expect(progressAt("purchased", "2026-01-01")).toMatchObject({ reachable: 7, window: null });
  });
  it("keeps Bolivian flake out of the plant until the end of its disclosed quarter", () => {
    expect(progressAt("bolivia", "2026-06-30")).toMatchObject({ reachable: 0, window: null });
    const window = progressAt("bolivia", "2026-07-01");
    expect(window.reachable).toBe(0);
    expect(window.window?.id).toBe("bolivia-arrival");
    expect(window.stages.every(stage => stage === "pending")).toBe(true);
    expect(progressAt("bolivia", "2026-09-29").reachable).toBe(0);
    expect(progressAt("bolivia", "2026-09-30")).toMatchObject({ reachable: 5, window: null });
  });
  it("opens mining after the spring restart, then hauling and processing when disclosed", () => {
    expect(progressAt("stibnite", "2026-04-01").reachable).toBe(0);
    expect(progressAt("stibnite", "2026-04-02").reachable).toBe(1);
    expect(progressAt("stibnite", "2026-08-16").reachable).toBe(1);
    expect(progressAt("stibnite", "2026-08-17").reachable).toBe(5);
    expect(progressAt("stibnite", "2026-08-25").reachable).toBe(6);
    expect(progressAt("stibnite", "2026-09-30").reachable).toBe(6);
    expect(progressAt("stibnite", "2026-11-01").reachable).toBe(0);
  });
  it("holds the DLA truck until the June disclosure and respects the winter mining shutdown", () => {
    expect(dlaDispatchAvailable(dayTime("2026-06-29"))).toBe(false);
    expect(dlaDispatchAvailable(dayTime("2026-06-30"))).toBe(true);
    for (const date of ["2026-01-15", "2026-03-31", "2026-11-15"]) expect(stibniteMiningSeason(dayTime(date))).toBe(false);
    for (const date of ["2026-04-02", "2026-10-31"]) expect(stibniteMiningSeason(dayTime(date))).toBe(true);
  });
  it("ignores stated targets when activating stages", () => {
    const fake = FOUNDRY_LEDGER.map(event => event.id === "bolivia-arrival" ? { ...event, evidence: "target" as const } : event);
    expect(routeProgress(ROUTES.bolivia, dayTime("2026-09-30"), fake).reachable).toBe(0);
  });
});
describe("scrubbing determinism", () => {
  it("reproduces every parcel from the playhead alone, in any seek order", () => {
    const snapshot = (at: number) => ROUTE_ORDER.map(id => Array.from({ length: 10 }, (_, i) => routeParcel(ROUTES[id], at, i, 10, ROUTES[id].stages.length)));
    const at = dayTime("2026-07-19") + 0.37 * DAY_MS;
    const first = snapshot(at);
    for (const other of [dayTime("2026-01-01"), dayTime("2026-09-30"), at - 3 * DAY_MS]) snapshot(other);
    expect(snapshot(at)).toEqual(first);
  });
  it("matches the playback clock after forward and backward seeks", () => {
    const clock = new FoundryClock(dayTime("2026-01-01"), dayTime("2026-09-30"), FOUNDRY_LEDGER);
    const target = dayTime("2026-05-20");
    clock.seek(dayTime("2026-09-01")); clock.seek(target);
    const viaSeek = routeParcel(ROUTES.purchased, clock.at, 3, 10, 7);
    clock.seek(dayTime("2026-02-01")); clock.play(); clock.step(1e9); clock.seek(target);
    expect(routeParcel(ROUTES.purchased, clock.at, 3, 10, 7)).toEqual(viaSeek);
    expect(leadStage(ROUTES.purchased, clock.at, 7)).toBe(routeParcel(ROUTES.purchased, clock.at, 0, 1, 7)!.stage);
  });
  it("schedules illustrative trucks deterministically and only for on-site routes", () => {
    const at = dayTime("2026-04-04") + 0.2 * DAY_MS;
    expect(truckPose(ROUTES.purchased, at, "receive", 7, TRUCK_PATHS)).toEqual(truckPose(ROUTES.purchased, at, "receive", 7, TRUCK_PATHS));
    expect(truckPose(ROUTES.stibnite, at, "receive", 6, TRUCK_PATHS)).toBeNull();
    expect(truckPose(ROUTES.bolivia, at, "dispatch", 5, TRUCK_PATHS)).toBeNull();
    expect(truckPose(ROUTES.bolivia, at, "receive", 0, TRUCK_PATHS)).toBeNull();
    // Physical arrival at yard speed, then a loading dwell independent of parcel-token cadence.
    const secondsToTime = (seconds: number) => ACTIVITY_EPOCH + seconds * DAY_MS * 30.4375 / 20;
    const arrive = travelPath(TRUCK_PATHS.receiveIn).total / 4.5;
    const parked = truckPose(ROUTES.purchased, secondsToTime(arrive + 5), "receive", 7, TRUCK_PATHS)!;
    expect([parked.x, parked.z]).toEqual([...last(TRUCK_PATHS.receiveIn)]);
    expect(truckPose(ROUTES.purchased, secondsToTime(arrive + 8), "receive", 7, TRUCK_PATHS)).toEqual(parked);
    for (const role of ["receive", "dispatch"] as const) expect(TRUCK_PATHS[`${role}Out`][0]).toEqual(last(TRUCK_PATHS[`${role}In`]));
    let seen = 0;
    for (let step = 0; step < 500; step++) if (truckPose(ROUTES.purchased, secondsToTime(step), "dispatch", 7, TRUCK_PATHS)) seen++;
    expect(seen).toBeGreaterThan(0); expect(seen).toBeLessThan(500);
    let previous = truckPose(ROUTES.purchased, secondsToTime(0), "receive", 7, TRUCK_PATHS);
    for (let seconds = .1; seconds < 400; seconds += .1) {
      const next = truckPose(ROUTES.purchased, secondsToTime(seconds), "receive", 7, TRUCK_PATHS);
      if (previous && next) expect(Math.hypot(previous.x - next.x, previous.z - next.z)).toBeLessThan(1);
      previous = next;
    }
  });
});
