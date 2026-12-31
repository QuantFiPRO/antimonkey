import { describe,expect,it } from "vitest";
import { FOUNDRY_LEDGER,FOUNDRY_RANGE,FOUNDRY_SOURCES,REPORTED_THROUGH } from "../../../../shared/data/foundryLedger";
import { DAY_MS,crossedEvents,dayTime,effectiveTime,facilitySince,isPlanned,reconstruct } from "../model";
import { FLOW_OPACITY,ROUTES,routeProgress,routeVisible } from "../../playback/routes/routes";
import { timelineTicks } from "../../../ui/controls/FoundryDock";
import experienceSourceEntry from "../../../ui/screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "../../../ui/status/readouts/FoundryReadouts.tsx?raw";
import routesTabSource from "../../../ui/controls/navigation/FoundryRoutes.tsx?raw";
import motionSourceEntry from "../../../procedural/scene/motion/sceneMotion.tsx?raw";
import motionSourcePart1 from "../../../procedural/scene/motion/sceneRouteVehicles.tsx?raw";
import playbackSource from "../../../ui/controls/usePlayback.ts?raw";
import schematicSource from "../../../ui/controls/navigation/FoundrySchematic.tsx?raw";
import { FALLBACK_VIEW,groundToPlan } from "../../../procedural/terrain/layout/layout";



const motionSource = [motionSourceEntry, motionSourcePart1].join("\n");
const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
const stateAt = (date: string) => reconstruct(dayTime(date), FOUNDRY_LEDGER);
const stibniteAt = (at: number, ledger = FOUNDRY_LEDGER) => routeProgress(ROUTES.stibnite, at, ledger).reachable;
const days = (from: string, to: string) => {
  const out: number[] = [];
  for (let at = dayTime(from); at <= dayTime(to); at += DAY_MS) out.push(at);
  return out;
};

describe("Stibnite Hill never appears before UAMY holds it", () => {
  it("dates the hold to the first documented re-purchase, May 2025, from an SEC filing", () => {
    const event = FOUNDRY_LEDGER.find(item => item.id === "stibnite-hill-reacquired")!;
    expect(event).toMatchObject({ when: { kind: "month", month: "2025-05" }, evidence: "filing", sourceId: "q3_2025" });
    expect(FOUNDRY_SOURCES.q3_2025.locator).toContain("In May 2025, the Company paid $230,000 to acquire the surface rights");
    expect(facilitySince("stibnite-hill", FOUNDRY_LEDGER)).toBe(dayTime("2025-05-31"));
  });

  it("offers nothing Stibnite Hill before the hold, and the route only once Radersburg is held too", () => {
    for (const date of ["2025-01-01", "2025-05-30"]) {
      expect(stateAt(date).facilities["stibnite-hill"].status).toBe("unknown");
      expect(routeVisible("stibnite", stateAt(date))).toBe(false);
    }
    // January 1–15, 2026: Stibnite Hill is held but the Radersburg mill has not closed.
    expect(stateAt("2026-01-01").facilities["stibnite-hill"].status).toBe("acquired");
    expect(routeVisible("stibnite", stateAt("2026-01-15"))).toBe(false);
    expect(routeVisible("stibnite", stateAt("2026-01-16"))).toBe(true);
    expect(routesTabSource).toContain("ROUTE_ORDER.filter(id => routeVisible(id, state))");
    expect(experienceSource).toContain('{route === "stibnite" && <FoundrySchematic');
  });

  it("moves no Stibnite Hill material on any day before both sites are held, whatever the ledger", () => {
    const withoutHold = FOUNDRY_LEDGER.filter(event => event.id !== "stibnite-hill-reacquired");
    for (const at of days("2026-04-02", "2026-10-31")) expect(stibniteAt(at, withoutHold)).toBe(0);
    const hill = facilitySince("stibnite-hill", FOUNDRY_LEDGER)!, mill = facilitySince("radersburg", FOUNDRY_LEDGER)!;
    for (const at of days(FOUNDRY_RANGE.start, FOUNDRY_RANGE.end)) if (stibniteAt(at) > 0) expect(at >= hill && at >= mill).toBe(true);
  });

  it("draws no Stibnite Hill ore outside the one documented season", () => {
    expect(stibniteAt(dayTime("2026-09-30"))).toBeGreaterThan(0);
    for (const date of ["2026-11-15", "2027-06-15", "2028-07-01"]) expect(stibniteAt(dayTime(date)), date).toBe(0);
  });
});

describe("planned operations through 2028", () => {
  const planned = FOUNDRY_LEDGER.filter(isPlanned);

  it("runs to September 30, 2028 with Bolivia, Radersburg-route and Idaho JV milestones", () => {
    expect(FOUNDRY_RANGE).toMatchObject({ start: "2024-08-15", end: "2028-09-30", reported: "2026-09-30" });
    const ids = FOUNDRY_LEDGER.map(event => event.id);
    for (const id of ["jv-agreement", "jv-construction", "jv-completion", "bolivia-test-cargo", "bolivia-full-rate", "stibnite-season-end", "radersburg-wet", "stibnite-processing"]) expect(ids).toContain(id);
    expect(Math.max(...FOUNDRY_LEDGER.map(effectiveTime))).toBeLessThanOrEqual(dayTime(FOUNDRY_RANGE.end));
  });

  it("keeps later plant operations as targets or scenarios while allowing off-site notices", () => {
    for (const event of FOUNDRY_LEDGER.filter(item => effectiveTime(item) > REPORTED_THROUGH && !isPlanned(item))) {
      for (const effect of event.effects) expect(effect, event.id).toMatchObject({ kind: "facility", facility: "nolan-creek", status: "bulk-sampling" });
    }
    for (const event of planned) {
      expect(event.title, event.id).toMatch(event.evidence === "scenario" ? /^SCENARIO: / : /^TARGET: /);
      if (event.evidence === "scenario") expect(event.detail, event.id).toMatch(/assumption|draws no/);
    }
  });

  it("never lets a plan become reported operations", () => {
    const reported = reconstruct(REPORTED_THROUGH, FOUNDRY_LEDGER), end = reconstruct(dayTime(FOUNDRY_RANGE.end), FOUNDRY_LEDGER);
    expect(end.applied.slice(reported.applied.length)).toEqual(["nolan-creek-bulk-sample", "the-line-167"]);
    expect(end.facilities["nolan-creek"].status).toBe("bulk-sampling");
    expect({ ...end, at: 0, applied: reported.applied, facilities: { ...end.facilities, "nolan-creek": reported.facilities["nolan-creek"] } }).toEqual({ ...reported, at: 0 });
    for (const event of planned) expect(end.applied).not.toContain(event.id);
    expect(end.facilities["idaho-jv"].status).toBe("planned");
    expect(end.routes.bolivia).toBe("arrived");
    expect(end.facilities.expansion.functionalLines).toBeNull();
    expect(end.actualOutput).toBeNull();
  });

  it("raises no notice for plans or quiet markers", () => {
    const all = crossedEvents(dayTime(FOUNDRY_RANGE.start) - 1, dayTime(FOUNDRY_RANGE.end), FOUNDRY_LEDGER);
    expect(all.some(event => isPlanned(event) || event.quiet)).toBe(false);
    expect(all.map(event => event.id)).not.toContain("jv-agreement");
  });

  it("draws the forecast as a projection: ghosted material, no heat, no trucks, a labelled zone", () => {
    expect(FLOW_OPACITY.forecast).toBeLessThan(0.5);
    expect(motionSource).toContain("if (forecast || !vessel || !cutaway");
    expect(motionSource).toContain("available && !forecast ? truckPose(");
    expect(experienceSource).toContain("const forecast = at > REPORTED_THROUGH;");
    expect(experienceSource).toContain('className={`foundry-page${forecast ? " is-forecast" : ""}${sceneMode === "blender" ? " has-nav" : ""}`}');
  });

  it("keeps the original 20 s per month pace and labels the years on the scrubber", () => {
    expect(playbackSource).toContain("(end - start) / (30.4375 * DAY_MS) * 20_000");
    const ticks = timelineTicks(dayTime(FOUNDRY_RANGE.start), dayTime(FOUNDRY_RANGE.end));
    // V16: the August 15, 2024 opening, then quarters from October 2024 through July 2028.
    expect(ticks).toHaveLength(17);
    expect(ticks.filter(tick => tick.year).map(tick => tick.label)).toEqual(["Aug 2024", "2025", "2026", "2027", "2028"]);
  });
});

describe("the forecast boundary", () => {
  it("keeps all of the last reported day reported, and starts the forecast the next morning", () => {
    expect(REPORTED_THROUGH).toBe(dayTime(FOUNDRY_RANGE.reported) + DAY_MS - 1);
    expect(dayTime("2026-09-30") + DAY_MS / 2 > REPORTED_THROUGH).toBe(false);
    expect(dayTime("2026-10-01") > REPORTED_THROUGH).toBe(true);
  });

  it("ghosts the off-site schematic too, and fades the flow line in place", () => {
    expect(experienceSource).toContain("reduced={reduced} forecast={forecast} />}");
    expect(schematicSource).toContain('className={`foundry-schematic${forecast ? " is-forecast" : ""}`}');
    expect(schematicSource).toContain("flotationLive && !forecast");
    expect(motionSource).toContain("useEffect(() => { bright.opacity = forecast ? 0.3 : 0.85; invalidate(); }, [bright, forecast, invalidate]);");
    expect(motionSource).not.toMatch(/opacity: forecast \? 0\.3 : 0\.85, depthWrite: false \}\), \[route\.color, forecast\]/);
  });

  it("pins overlays on the static plan with the plan's own cover scaling", () => {
    const centre = groundToPlan([FALLBACK_VIEW.minX + FALLBACK_VIEW.width / 2, FALLBACK_VIEW.minZ + FALLBACK_VIEW.depth / 2], 1200, 700);
    expect(centre).toEqual({ left: 600, top: 350 });
    const east = groundToPlan([10, 0], 1200, 700);
    expect(east.left - centre.left).toBeCloseTo(10 * Math.max(1200 / FALLBACK_VIEW.width, 700 / FALLBACK_VIEW.depth));
  });
});
