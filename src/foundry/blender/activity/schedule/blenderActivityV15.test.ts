import { describe, expect, it } from "vitest";
import { REPORTED_THROUGH } from "../../../../shared/data/foundryLedger";
import { activitySeconds, emptyPose, sampleTravel } from "../../../operations/playback/activity";
import {
  BLENDER_ACTORS, DELIVERY, GAP_SLOTS, LOT_SLOTS, SITE_DAY, blenderActivityAtSeconds, blenderActorPose, blenderSiteObstacles, emptyBlenderPose,
  siteDayQuiet, siteLevel, siteTripRuns, type BlenderActor, type BlenderActorPose,
} from "../motion/blenderActivity";
import { dayTime } from "../../../operations/production/model";
import { testTimeout } from "../../../../shared/support/lib/testTimeout";

const SITE = BLENDER_ACTORS.filter(actor => actor.role === "site");
const byId = (id: string) => BLENDER_ACTORS.find(actor => actor.id === id)!;
const at = (seconds: number) => blenderActivityAtSeconds(seconds);
/** The page's own rule: after the last reported day the scene is a labelled forecast. */
const pose = (actor: BlenderActor, seconds: number, out = emptyBlenderPose()) => blenderActorPose(actor, at(seconds), false, at(seconds) > REPORTED_THROUGH, out);
const END = activitySeconds(dayTime("2028-09-30"));
/** V16: the timeline opens on August 15, 2024, before the V15 activity epoch (negative activity seconds). */
const FIRST = activitySeconds(dayTime("2024-08-15"));
const visibleCount = (seconds: number, actors: readonly BlenderActor[] = BLENDER_ACTORS) => actors.filter(actor => pose(actor, seconds).visible).length;
/** Mean number of visible actors over [from, to). */
function meanVisible(from: number, to: number, actors: readonly BlenderActor[] = BLENDER_ACTORS) {
  let sum = 0, n = 0;
  for (let s = from; s < to; s += .5) { sum += visibleCount(s, actors); n++; }
  return sum / n;
}

describe("V15 site life: more believable activity, especially in the forecast", () => {
  it("keeps the forecast alive (October 2026 on) instead of hiding every actor", () => {
    const forecastStart = Math.ceil(activitySeconds(REPORTED_THROUGH) / SITE_DAY) * SITE_DAY;
    for (let day = forecastStart; day + SITE_DAY <= END; day += SITE_DAY) {
      const mean = meanVisible(day, day + SITE_DAY);
      // V14 showed nothing here; V15 shows a working site without crowding it.
      expect(mean, `site day from ${new Date(at(day)).toISOString().slice(0, 10)}`).toBeGreaterThan(siteDayQuiet(day / SITE_DAY) ? 4 : 7);
    }
    // Never a reported-only illustration in the forecast.
    for (let s = forecastStart; s < END; s += 1) for (const actor of BLENDER_ACTORS.filter(item => ["semi", "construction", "crew"].includes(item.role))) expect(pose(actor, s).visible).toBe(false);
  });
  it("scales activity up by era and stays modest: never more than 24 actors at once", () => {
    let peak = 0;
    for (let s = FIRST; s < END; s += .5) peak = Math.max(peak, visibleCount(s));
    expect(peak).toBeLessThanOrEqual(24);
    // V16's eight-actor DoD visit cast is drawn only inside its documented week.
    expect(BLENDER_ACTORS.filter(actor => actor.role !== "visit").length).toBeLessThanOrEqual(24);
    // Generic life only (construction machinery comes and goes with its phases).
    const early = meanVisible(0, SITE_DAY, SITE), commissioned = meanVisible(3 * SITE_DAY, 4 * SITE_DAY, SITE), late = meanVisible(6 * SITE_DAY, 7 * SITE_DAY, SITE);
    expect(siteLevel(at(0))).toBe(0); expect(siteLevel(at(3 * SITE_DAY))).toBe(2); expect(siteLevel(at(6 * SITE_DAY))).toBe(4);
    expect(commissioned).toBeGreaterThan(early * 1.5);
    expect(late).toBeGreaterThanOrEqual(commissioned);
  });
  it("gives the day a rhythm: a shift-change burst, a quieter weekend-like day, an evening lull", () => {
    const walkers = SITE.filter(actor => actor.rig === "worker" && !actor.id.includes("driver"));
    // Burst: several people set off within ten seconds a quarter into a normal 2028 day.
    const starts = walkers.flatMap(actor => actor.site!.trips.filter(trip => siteTripRuns(trip, 6)).map(trip => trip.start));
    expect(starts.filter(start => start >= 24 && start <= 34).length).toBeGreaterThanOrEqual(3);
    // Parked cars: fewer on the lighter day (index 5) than on its neighbours, at the same hour.
    const cars = SITE.filter(actor => actor.kind === "car");
    const parked = (dayIndex: number) => cars.filter(actor => { const p = pose(actor, dayIndex * SITE_DAY + 60); return p.visible && !p.traveling; }).length;
    expect(siteDayQuiet(5)).toBe(true);
    expect(parked(5)).toBeLessThan(Math.min(parked(4), parked(6)));
    expect(parked(5)).toBeGreaterThanOrEqual(1);
    // The lull: the last cars are driving away, none stays parked, and nobody is walking.
    for (const dayIndex of [3, 4, 6]) for (let s = dayIndex * SITE_DAY + 112; s < dayIndex * SITE_DAY + 119.5; s += .5) {
      expect(cars.filter(actor => { const p = pose(actor, s); return p.visible && !p.traveling; }).map(actor => actor.id)).toEqual([]);
      expect(walkers.filter(actor => pose(actor, s).visible).map(actor => actor.id)).toEqual([]);
    }
  });
  it("varies which actors work from day to day, deterministically", () => {
    const pattern = (dayIndex: number) => SITE.map(actor => actor.site!.trips.map(trip => +siteTripRuns(trip, dayIndex)).join("")).join("|");
    const days = [3, 4, 5, 6].map(pattern);
    expect(new Set(days).size).toBeGreaterThan(2);
    expect([3, 4, 5, 6].map(pattern)).toEqual(days);
  });
  it("gates every trip as a whole: an actor never runs two trips at once and never jumps", () => {
    for (const actor of SITE) {
      const windows: [number, number][] = [];
      for (let day = 0; day * SITE_DAY < END; day++) for (const trip of actor.site!.trips) if (siteTripRuns(trip, day)) windows.push([day * SITE_DAY + trip.start, day * SITE_DAY + trip.start + trip.plan.duration]);
      windows.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < windows.length; i++) expect(windows[i][0], `${actor.id} overlaps its previous trip`).toBeGreaterThanOrEqual(windows[i - 1][1]);
    }
    // Continuous motion while visible: nothing teleports between 0.1 s samples (cars at most 4.8 m/s).
    const previous = new Map<string, BlenderActorPose>();
    for (let s = 3 * SITE_DAY; s < 5 * SITE_DAY; s += .1) for (const actor of SITE) {
      const now = pose(actor, s), before = previous.get(actor.id);
      if (before?.visible && now.visible) expect(Math.hypot(now.x - before.x, now.z - before.z), `${actor.id} jumps at ${s.toFixed(1)}s`).toBeLessThan(.6);
      previous.set(actor.id, now);
    }
  });
  it("appears and leaves only at an entrance, a door or a parking bay", () => {
    for (const actor of SITE.filter(item => item.rig !== "forklift")) {
      const ends = actor.site!.trips.flatMap(trip => [trip.plan.legs[0].path, trip.plan.legs[trip.plan.legs.length - 1].path]).flatMap(path => [path.points[0], path.points[path.points.length - 1]]);
      // The timeline's first frame already shows actors under way (V16 opening life): no pop there.
      let was = pose(actor, FIRST).visible, last = pose(actor, FIRST);
      for (let s = FIRST; s < END; s += .1) {
        const now = pose(actor, s);
        if (now.visible !== was) {
          const p = now.visible ? now : last;
          expect(Math.min(...ends.map(([x, z]) => Math.hypot(p.x - x, p.z - z))), `${actor.id} pops at ${s.toFixed(1)}s (${p.x.toFixed(1)},${p.z.toFixed(1)})`).toBeLessThan(.8);
        }
        was = now.visible; last = now;
      }
    }
  }, testTimeout(30_000));
  it("parks at the process building, never on the removed front shed's ground (now crossed by the entrance branch)", () => {
    expect(blenderSiteObstacles().filter(item => item.name.startsWith("Legacy_SmallEastServiceShed"))).toEqual([]);
    // V16: the photographed entrance branch runs across the removed shed's footprint, so people and
    // vehicles may pass over it; nothing waits, works or parks there.
    const inFootprint = (x: number, z: number) => x > 34.5 && x < 41.5 && z > -53.5 && z < -42.5;
    for (const actor of SITE) for (const trip of actor.site!.trips) for (const leg of trip.plan.legs) {
      if (leg.leg === 1 || leg.leg === 0) continue;
      const sample = emptyPose();
      sampleTravel(leg.path, leg.from, sample);
      expect(inFootprint(sample.x, sample.z), `${actor.id} waits at (${sample.x.toFixed(1)},${sample.z.toFixed(1)})`).toBe(false);
    }
    // Parked cars sit nose-in at their bays, facing the USAC gable (west).
    for (const id of ["v15-car-a", "v15-car-b", "v15-car-c"]) {
      const car = byId(id), parked: BlenderActorPose[] = [];
      for (let s = 3 * SITE_DAY; s < 7 * SITE_DAY; s += .5) { const p = pose(car, s); if (p.visible && !p.traveling) parked.push(p); }
      expect(parked.length, id).toBeGreaterThan(50);
      for (const p of parked.filter(item => item.x < 46)) {
        expect(LOT_SLOTS.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < .05)).toBe(true);
        expect(Math.abs(Math.abs(p.angle) - Math.PI / 2)).toBeLessThan(.05);
      }
    }
  });
  it("runs the site semi after the May 2026 delivery: a flatbed loaded stack by stack, and a closed van", () => {
    // V17: the flatbed arrives empty and the yard forklift loads the three staged bags onto its deck one
    // at a time (V15 drew a full 22-bag cargo that never changed); other trips bring the closed van.
    const site = byId("v15-feed-semi"), fork = BLENDER_ACTORS.find(actor => actor.role === "loading")!;
    let visible = 0, arrivals = 0, was = false, vans = 0, flatbeds = 0, lastDeck = 0, maxDeck = 0;
    for (let s = 0; s < END; s += .25) {
      const p = pose(site, s);
      if (p.visible && !was) { arrivals++; lastDeck = 0; if (p.van) vans++; else flatbeds++; }
      was = p.visible;
      if (!p.visible) continue;
      visible++;
      // Never alongside the illustrated May 2026 delivery, and only once it has gone.
      expect(s).toBeGreaterThan(DELIVERY.gone);
      let yaw = Math.abs(p.angle - p.trailer.angle) % (2 * Math.PI);
      if (yaw > Math.PI) yaw = 2 * Math.PI - yaw;
      expect(yaw).toBeLessThan(.9);
      expect(p.cargo).toBeNull();
      if (p.van) { expect(p.deckBags).toBe(0); continue; }
      // Each set-down adds the next stack, front to rear; none ever leaves before the truck does.
      expect([0, 0b1, 0b11, 0b111]).toContain(p.deckBags);
      expect(p.deckBags).toBeGreaterThanOrEqual(lastDeck);
      if (p.deckBags > lastDeck) {
        const f = pose(fork, s);
        expect(f.visible && !f.loaded, `forks hand the stack over at ${s}`).toBe(true);
      }
      lastDeck = p.deckBags; maxDeck = Math.max(maxDeck, p.deckBags);
      // The staging slots give up one bag per stack loaded.
      const stacks = (p.deckBags & 1) + (p.deckBags >> 1 & 1) + (p.deckBags >> 2 & 1);
      expect(pose(fork, s).staged).toBeLessThanOrEqual(3 - stacks);
    }
    expect(arrivals).toBeGreaterThanOrEqual(2); expect(arrivals).toBeLessThanOrEqual(4);
    expect(vans).toBeGreaterThanOrEqual(1); expect(flatbeds).toBeGreaterThanOrEqual(1);
    expect(visible).toBeGreaterThan(400);
    expect(maxDeck).toBe(0b111);
  });
  it("fills the feed slots by the process building trip by trip and clears them overnight", () => {
    const gap = byId("v15-forklift-gap");
    expect(gap.stages?.[0].slots).toBe(GAP_SLOTS);
    for (const dayIndex of [3, 4, 6]) {
      let previous = 0, max = 0;
      for (let s = dayIndex * SITE_DAY; s < (dayIndex + 1) * SITE_DAY; s += .25) {
        const p = pose(gap, s);
        expect(p.visible).toBe(true);
        expect(p.staged).toBeGreaterThanOrEqual(previous);
        previous = p.staged; max = Math.max(max, p.staged);
      }
      expect(max).toBeGreaterThanOrEqual(2);
      expect(pose(gap, (dayIndex + 1) * SITE_DAY + .1).staged).toBe(0);
    }
  });
  it("evaluates the whole cast cheaply", () => {
    const pool = BLENDER_ACTORS.map(() => emptyBlenderPose());
    const batch = (from: number) => {
      const start = performance.now();
      for (let frame = from; frame < from + 200; frame++) BLENDER_ACTORS.forEach((actor, i) => blenderActorPose(actor, at(400 + frame * .016), false, true, pool[i]));
      return (performance.now() - start) / 200;
    };
    batch(0); // warm-up: JIT and first-touch allocation are not the steady-state cost
    // Node-only CPU per frame for the whole cast; the browser frame also renders. The best of
    // five batches, so a busy build server (the nightly deploy runs this beside other work)
    // cannot fail a cost bound that is about the code, not the machine's load.
    const best = Math.min(...[1, 2, 3, 4, 5].map(index => batch(index * 200)));
    expect(best).toBeLessThan(.2);
  });
});
