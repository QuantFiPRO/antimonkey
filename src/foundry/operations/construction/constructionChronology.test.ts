import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FOUNDRY_LEDGER } from "../../../shared/data/foundryLedger";
import { CONSTRUCTION_COMPLETE_AT, INCOMPLETE_SHELL_LIMIT, constructionAt, constructionKey, constructionNote } from "./construction";
import { cutawayScopes, NO_CUTAWAY, phaseVisible, type BlenderMetadata } from "../../blender/scene/blenderScene";
import { blenderInteriorParts } from "../../blender/scene/interior/blenderInterior";
import { DAY_MS, dayTime, reconstruct } from "../production/model";
import { buildPlant, furnaceDisplay } from "../../procedural/plant/plant";
import { FoundryClock } from "../playback/clock/playback";

const binary = readFileSync(new URL("../../assets/thompson-falls-v13.glb", import.meta.url));
const glb = JSON.parse(binary.subarray(20, 20 + binary.readUInt32LE(12)).toString("utf8")) as { nodes: { extras?: BlenderMetadata }[] };
const authored = glb.nodes.flatMap(node => node.extras?.foundryPhase ? [node.extras] : []);
const plantAt = (at: number, cutaway = false) => buildPlant({ expansion: furnaceDisplay(reconstruct(at, FOUNDRY_LEDGER)).phase, construction: constructionAt(at), cutaway });
const roofBays = (at: number) => plantAt(at).filter(part => part.zone === "smelting" && part.shape === "gable").length;
const visibleAuthored = (at: number) => authored.map(meta => phaseVisible(meta, constructionAt(at), NO_CUTAWAY));

describe("evidence-bounded construction chronology in both renderers", () => {
  it.each(["2025-12-10", "2025-12-15", "2025-12-31"])("keeps %s at the flat foundation era without treating release dates as filming dates", date => {
    const at = dayTime(date), state = constructionAt(at);
    expect(state).toMatchObject({ phase: "foundation", slab: 1, frames: 0, walls: 0, roof: 0, equipment: 0 });
    expect(roofBays(at)).toBe(0);
    expect(plantAt(at).filter(part => part.zone === "smelting" && part.color === "#85382f")).toHaveLength(0);
    expect(authored.filter(meta => ["steel", "enclosure", "roof"].includes(meta.foundryPhase!)).every(meta => !phaseVisible(meta, state, NO_CUTAWAY))).toBe(true);
    expect(constructionNote(state)).toContain("episode release dates are not filming dates");
  });

  it("does not treat Episode 2's January 12 publication as a dated foundation or completed-building observation", () => {
    const at = dayTime("2026-01-12"), state = constructionAt(at);
    expect(state.phase).toBe("steel");
    expect(state.frames).toBeGreaterThan(0);
    expect(state.frames).toBeLessThan(1);
    expect(state.walls).toBe(0); expect(state.roof).toBe(0);
    expect(roofBays(at)).toBe(0);
    expect(constructionNote(state)).toContain("steel frame rises through the winter");
  });

  it("retains a visibly unfinished shell through May 13, not merely a fraction below one", () => {
    const complete = constructionAt(CONSTRUCTION_COMPLETE_AT), completedRoofBays = roofBays(CONSTRUCTION_COMPLETE_AT);
    expect(completedRoofBays).toBe(8);
    for (const date of ["2026-03-19", "2026-04-01", "2026-05-01", "2026-05-13"]) {
      const at = dayTime(date), state = constructionAt(at);
      for (const field of ["frames", "walls", "roof"] as const) expect(state[field]).toBeLessThanOrEqual(INCOMPLETE_SHELL_LIMIT);
      expect(roofBays(at)).toBeLessThan(completedRoofBays);
      for (const phase of ["steel", "enclosure", "roof"] as const) {
        const pieces = authored.filter(meta => meta.foundryPhase === phase);
        expect(pieces.length).toBeGreaterThan(0);
        expect(pieces.filter(meta => phaseVisible(meta, state, NO_CUTAWAY)).length).toBeLessThan(pieces.filter(meta => phaseVisible(meta, complete, NO_CUTAWAY)).length);
      }
    }
    expect(constructionAt(CONSTRUCTION_COMPLETE_AT - 1).roof).toBe(INCOMPLETE_SHELL_LIMIT);
    expect(complete).toMatchObject({ phase: "commissioning", frames: 1, walls: 1, roof: 1, equipment: 1 });
  });

  it("overlaps cold installation and unfinished enclosure without moving the May 14 evidence gate", () => {
    const at = dayTime("2026-04-20"), state = reconstruct(at, FOUNDRY_LEDGER), construction = constructionAt(at);
    expect(construction.equipment).toBeGreaterThan(0); expect(construction.roof).toBeGreaterThan(0); expect(construction.roof).toBeLessThan(1);
    const procedural = plantAt(at, true).filter(part => part.zone === "smelting" && part.shape === "octagon");
    const blender = blenderInteriorParts(state, construction).filter(part => part.zone === "smelting" && part.shape === "octagon");
    expect(procedural.length).toBeGreaterThan(0); expect(procedural.length).toBeLessThan(9); expect(blender.length).toBe(procedural.length);
    expect(furnaceDisplay(state).phase).toBe("construction");
    expect(furnaceDisplay(reconstruct(CONSTRUCTION_COMPLETE_AT, FOUNDRY_LEDGER))).toMatchObject({ installed: 9, functionalLines: 3, utilization: "undisclosed" });
    // The cutaway opens the expansion hall only; legacy roofs stay on (V13 roof regression fix).
    const complete = constructionAt(CONSTRUCTION_COMPLETE_AT);
    expect(authored.filter(meta => meta.foundryRoofScope === "expansion").length).toBeGreaterThan(10);
    expect(authored.filter(meta => meta.foundryRoofScope === "expansion").every(meta => !phaseVisible(meta, complete, cutawayScopes(true, false)))).toBe(true);
    expect(authored.filter(meta => meta.foundryRoofScope === "legacy").every(meta => phaseVisible(meta, complete, cutawayScopes(true, true)))).toBe(true);
  });

  it("reconstructs monotonically and reproduces direct seeks after playback or a backwards seek", () => {
    const start = dayTime("2025-04-01"), end = dayTime("2026-06-01");
    let previous = constructionAt(start);
    for (let at = start; at <= CONSTRUCTION_COMPLETE_AT; at += DAY_MS) {
      const state = constructionAt(at);
      for (const field of ["grading", "slab", "frames", "walls", "roof", "equipment"] as const) {
        expect(state[field]).toBeGreaterThanOrEqual(previous[field]); expect(state[field]).toBeLessThanOrEqual(1);
      }
      previous = state;
    }
    const clock = new FoundryClock(start, end, FOUNDRY_LEDGER, end - start);
    for (const date of ["2025-12-10", "2025-12-15", "2026-01-12", "2026-04-20", "2026-05-14"]) {
      const target = dayTime(date), direct = constructionAt(target), geometry = plantAt(target), visibility = visibleAuthored(target);
      clock.seek(target - DAY_MS); clock.play(); clock.step(DAY_MS);
      expect(constructionAt(clock.at)).toEqual(direct); expect(constructionKey(constructionAt(clock.at))).toBe(constructionKey(direct));
      expect(plantAt(clock.at)).toEqual(geometry); expect(visibleAuthored(clock.at)).toEqual(visibility);
      clock.seek(end); clock.seek(target);
      expect(plantAt(clock.at)).toEqual(geometry); expect(visibleAuthored(clock.at)).toEqual(visibility);
    }
  });
});
