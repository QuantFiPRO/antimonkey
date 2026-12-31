import { describe,expect,it } from "vitest";
import { FOUNDRY_LEDGER,FOUNDRY_RANGE,REPORTED_THROUGH } from "../../../shared/data/foundryLedger";
import { constructionAt,constructionKey,miningAt } from "./construction";
import { mineCutDepth,worksHeight } from "./earthworks";
import { revealsCommissioning } from "../../procedural/scene/motion/sceneReveal";
import { DAY_MS,dayTime,reconstruct } from "../production/model";
import { buildPlant,furnaceDisplay } from "../../procedural/plant/plant";
import { FoundryClock } from "../playback/clock/playback";
import { ACTORS,actorPose,emptyPose } from "../playback/activity";
import { CAPACITY_ANGLE,MAIN_SHOP,TERRACES } from "../../procedural/terrain/layout/layout";
import { ROUTES } from "../playback/routes/routes";
import { NOTICE_LAYOUT,noticePlacement } from "../../ui/status/readouts/overlay";
import experienceEntry from "../../ui/screens/FoundryExperience.tsx?raw";
import experiencePart1 from "../../ui/status/readouts/FoundryReadouts.tsx?raw";
import scene from "../../procedural/scene/ProceduralFoundryScene.tsx?raw";
import wrapper from "../../../shared/components/views/editorial/foundry/Foundry.tsx?raw";
import { stylesheetSource } from "../../../shared/styles/shell/stylesheetSource";


const experience = [experienceEntry, experiencePart1].join("\n");
const css = stylesheetSource("foundry.css");
const at = dayTime;
const partsAt = (date: string, cutaway = false) => { const time = at(date); return buildPlant({ expansion: furnaceDisplay(reconstruct(time, FOUNDRY_LEDGER)).phase, construction: constructionAt(time), cutaway }); };
describe("2025 construction history", () => {
  it("quantizes actual geometry state, so entering a cache bin from either direction is identical", () => {
    const before = constructionAt(at("2025-10-15")), after = constructionAt(at("2025-10-15") + 1000);
    expect(constructionKey(before)).toBe(constructionKey(after)); expect(before).toEqual(after);
  });
  it("opens with the legacy plant and no expansion or 2025/2026 financial leakage", () => {
    // V16: the timeline opens on August 15, 2024, the day China announced its antimony export controls.
    expect(FOUNDRY_RANGE.start).toBe("2024-08-15");
    for (const date of [FOUNDRY_RANGE.start, "2024-12-31", "2025-04-01"]) {
      const state = reconstruct(at(date), FOUNDRY_LEDGER);
      expect(state.facilities.legacy.status, date).toBe("operating"); expect(state.facilities.expansion.status, date).toBe("unknown");
      expect(state.routes.purchased, date).toBe("processing"); expect(state.routes.bolivia, date).toBe("undocumented");
      expect(state.revenue, date).toEqual({ company: null, antimony: null, dla: null });
      expect(state.deliveries, date).toEqual({}); expect(state.facilities.radersburg.status, date).toBe("unknown");
      expect(state.facilities["stibnite-hill"].status, date).toBe("unknown"); expect(state.financial, date).toEqual({});
      expect(partsAt(date).filter(p => p.zone === "smelting"), date).toHaveLength(0);
      expect(partsAt(date).some(p => p.zone === "legacy"), date).toBe(true);
    }
    // 2024 carries no cash figure until its own year-end balance (2024 10-K), never a 2025 or 2026 one.
    expect(reconstruct(at("2024-12-31"), FOUNDRY_LEDGER).cash).toBeNull();
    expect(reconstruct(at("2025-04-01"), FOUNDRY_LEDGER).cash).toMatchObject({ value: 18172120, asOf: "2024-12-31", sourceId: "fy2024" });
    expect(reconstruct(at("2026-01-01"), FOUNDRY_LEDGER).cash).toMatchObject({ value: 30494320, asOf: "2025-12-31" });
  });
  it.each([
    ["2025-04-01", "preconstruction"], ["2025-07-01", "preparation"], ["2025-10-15", "foundation"],
    ["2025-11-15", "foundation"], ["2025-12-20", "foundation"], ["2026-01-20", "steel"],
    ["2026-03-01", "enclosure"], ["2026-04-15", "equipment"], ["2026-05-14", "commissioning"],
  ])("seeks directly to %s as %s, independent of direction", (date, phase) => {
    const expected = partsAt(date); partsAt("2028-01-01"); partsAt("2025-04-01");
    expect(constructionAt(at(date)).phase).toBe(phase); expect(partsAt(date)).toEqual(expected);
    for (const p of expected) for (const n of [p.sx, p.sy, p.sz]) expect(n).toBeGreaterThan(0);
  });
  it("progresses slab, red frames, enclosure and cold equipment in sequence", () => {
    const oct = (date: string) => partsAt(date, true).filter(p => p.zone === "smelting" && p.shape === "octagon").length;
    expect(constructionAt(at("2025-10-15")).slab).toBeGreaterThan(0);
    expect(constructionAt(at("2025-10-15")).frames).toBe(0);
    expect(partsAt("2026-01-15").filter(p => p.color === "#85382f").length).toBeLessThan(partsAt("2026-03-01").filter(p => p.color === "#85382f").length);
    expect(partsAt("2026-01-15").some(p => p.zone === "smelting" && p.shape === "gable")).toBe(false);
    expect(partsAt("2026-03-01").filter(p => p.zone === "smelting" && p.shape === "gable").length).toBeLessThan(partsAt("2026-04-15").filter(p => p.zone === "smelting" && p.shape === "gable").length);
    expect(oct("2025-12-31")).toBe(0); expect(oct("2026-04-15")).toBeGreaterThan(0); expect(oct("2026-04-15")).toBeLessThan(9);
    expect(oct("2026-05-14")).toBe(9);
    expect(furnaceDisplay(reconstruct(at("2026-05-14"), FOUNDRY_LEDGER))).toMatchObject({ installed: 9, functionalLines: 3, utilization: "undisclosed" });
  });
  it.each([.5, 1, 2, 4])("pauses, seeks and restarts workers and construction at %sx", speed => {
    const start = at(FOUNDRY_RANGE.start), end = at(FOUNDRY_RANGE.end);
    const clock = new FoundryClock(start, end, FOUNDRY_LEDGER, (end - start) / (30.4375 * DAY_MS) * 20_000);
    clock.setSpeed(speed); clock.play(); clock.step(1000);
    // Without pacing (the default clock) history keeps the original 20 s per month at 1x.
    expect(clock.at - start).toBeCloseTo(speed * 30.4375 * DAY_MS / 20, -1);
    clock.pause(); const worker = ACTORS.find(a => a.kind === "worker")!;
    const pose = actorPose(worker, clock.at, false, false, emptyPose()); clock.step(10000);
    expect(actorPose(worker, clock.at, false, false, emptyPose())).toEqual(pose);
    clock.seek(at("2026-01-15")); expect(constructionAt(clock.at).phase).toBe("steel");
    clock.seek(clock.start); expect(clock.at).toBe(start); expect(constructionAt(clock.at).phase).toBe("preconstruction");
  });
  it("gates mining and preserves the separate flotation route", () => {
    expect(miningAt(at("2025-10-06"))).toMatchObject({ active: false, disturbed: false });
    expect(miningAt(at("2025-10-07"))).toMatchObject({ active: true, hammer: false });
    expect(miningAt(at("2025-10-08")).hammer).toBe(true);
    for (const d of ["2025-11-01", "2025-12-15", "2026-03-31", "2027-04-01"]) expect(miningAt(at(d)).active).toBe(false);
    expect(miningAt(at("2026-04-02")).active).toBe(true);
    expect(miningAt(at("2025-10-30")).destination).toContain("not yet owned");
    expect(miningAt(at("2026-01-16")).destination).not.toContain("not yet owned");
    expect(ROUTES.stibnite.scene).not.toBe("thompson-falls"); expect(ROUTES.stibnite.allocation).toBeNull();
    expect(ACTORS.find(a => a.id === "mine-haul")!.path.points[0][0]).toBeLessThan(-150);
    expect(reconstruct(REPORTED_THROUGH, FOUNDRY_LEDGER).facilities.radersburg.status).toBe("operating");
    expect(mineCutDepth(69.5, -48)).toBeCloseTo(1.7);
    expect(worksHeight(69.5, -48, false) - worksHeight(69.5, -48, true)).toBeCloseTo(1.7);
    expect(mineCutDepth(40, -48)).toBe(0);
  });
  it("retains commissioning emphasis only on playback crossing, never seek or reduced motion", () => {
    expect(revealsCommissioning({ phase: "construction", revision: 0 }, { phase: "installed", revision: 0 }, false)).toBe(true);
    expect(revealsCommissioning({ phase: "construction", revision: 0 }, { phase: "installed", revision: 1 }, false)).toBe(false);
    expect(revealsCommissioning({ phase: "construction", revision: 0 }, { phase: "installed", revision: 0 }, true)).toBe(false);
  });
});
describe("Session 4 presentation contracts", () => {
  it("keeps procedural nameplate rotation and a readable projected Blender label", () => {
    expect(CAPACITY_ANGLE).toBe(MAIN_SHOP.angle); expect(CAPACITY_ANGLE).toBe(TERRACES.lower.frame.angle);
    expect(experience).toContain('rotate(${CAPACITY_ANGLE}rad)');
    // V13: the reconstruction pins an upright nameplate to the expansion ridge.
    expect(experience).toContain('className={`foundry-capacity is-pinned');
  });
  it("uses a vector-icon cutaway control and preserves C (no emoji)", () => {
    expect(experience).toContain('aria-pressed={cutaway}'); expect(experience).toMatch(/cutaway \? <EyeOff [^>]*\/> : <Eye /);
    expect(experience).not.toMatch(/[❌✅]/u);
    expect(experience).toContain('key === "c"'); expect(experience).not.toContain('Roofs cut away');
  });
  it("keeps a wide centered toast below crowded controls", () => {
    expect(NOTICE_LAYOUT.maxWidth).toBe(800); // V15.1: short milestone copy reads on one line at desktop width.
    expect(noticePlacement(1280, 600, 1150, 62)).toMatchObject({ width: 800, inBand: false, top: 72 });
    expect(css).toContain('left: 50%; transform: translateX(-50%)');
  });
  it("removes the inset and reuses PageLoader behind the complete-frame gate", () => {
    expect(wrapper).toContain('<PageLoader label="Loading Foundry" fading={boot === "fading"} />'); expect(experience).toContain('<PageLoader label="Loading Foundry" />');
    for (const s of [wrapper, experience, scene]) expect(s).not.toMatch(/FoundryLoading|FoundrySketch|RadersburgInset|RadersburgFrame|radersburgInset/);
    expect(scene).toContain('gl.compileAsync(scene, camera)'); expect(scene).toContain('if (++frames.current === 1)');
    expect(scene).toContain('if (compiled.current) gl.render(scene, camera)'); expect(css).toMatch(/foundry-veil[^}]+background: #000/);
  });
});
