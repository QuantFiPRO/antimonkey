import { describe,expect,it } from "vitest";
import { FOUNDRY_SOURCES,REPORTED_THROUGH } from "../../../../shared/data/foundryLedger";
import { dayTime } from "../model";
import { CAPACITY_EXCLUDED,CAPACITY_STEPS,capacityExplanation,capacityFigures,capacityLines,companyCapacity } from "./capacity";
import { CAPACITY_ANCHOR,HALL,MAIN_SHOP,terraceAt } from "../../../procedural/terrain/layout/layout";
import { buildPlant } from "../../../procedural/plant/plant";
import capacitySource from "./capacity.ts?raw";
import experienceSourceEntry from "../../../ui/screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "../../../ui/status/readouts/FoundryReadouts.tsx?raw";


const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
const at = (date: string) => companyCapacity(dayTime(date), REPORTED_THROUGH);

describe("company-total capacity readout", () => {
  it("sums only the two smelters, each at its latest stated nameplate", () => {
    expect(at("2026-01-01")).toMatchObject({ tonsPerMonth: 275, tonsPerYear: 3300, atLeast: false, projected: false });
    expect(at("2026-06-29").tonsPerMonth).toBe(275);
    // "300+ tons per month ... beginning June 2026" applies at the end of June and replaces the 75 t old plant.
    const june = at("2026-06-30");
    expect(june).toMatchObject({ tonsPerMonth: 500, tonsPerYear: 6000, atLeast: true });
    expect(june.plants["thompson-falls"]?.tonsPerMonth).toBe(300);
    expect(june.plants.madero?.tonsPerMonth).toBe(200);
    expect(capacityFigures(june)).toBe("500+ TPM · 6,000+ TPY");
    expect(capacityLines(june)).toEqual(["500+ TPM", "6,000+ TPY"]);
  });

  it("never adds the 230 t new plant to the 75 t old plant, nor any feed stream", () => {
    expect(CAPACITY_STEPS.some(step => step.tonsPerMonth === 230)).toBe(false);
    expect(new Set(CAPACITY_STEPS.map(step => step.plant))).toEqual(new Set(["thompson-falls", "madero"]));
    const excluded = CAPACITY_EXCLUDED.map(item => item.stream);
    expect(excluded).toEqual(["Bolivian flake", "Idaho JV", "Radersburg mill", "Stibnite Hill"]);
    // Gross versus attributable is kept apart for the JV, and neither is added.
    const jv = CAPACITY_EXCLUDED.find(item => item.stream === "Idaho JV")!;
    expect(jv.grossTonsPerMonth! * jv.share!).toBe(490);
    expect(at("2028-12-31").tonsPerMonth).toBe(500);
  });

  it("states one basis and its limits, with a quoted source for every figure", () => {
    for (const step of CAPACITY_STEPS) {
      expect(FOUNDRY_SOURCES[step.sourceId], step.quote).toBeDefined();
      expect(step.quote.length).toBeGreaterThan(20);
    }
    const text = capacityExplanation(at("2026-07-15"));
    for (const phrase of ["Capacity, not output", "ton type not given", "× 12", "gross = attributable", "Not added: Bolivian flake"]) expect(text).toContain(phrase);
    expect(capacitySource).toContain("NEVER    Feed streams");
  });

  it("marks every figure past the last reported day as projected", () => {
    expect(at("2026-09-30").projected).toBe(false);
    expect(at("2026-10-01").projected).toBe(true);
    expect(capacityExplanation(at("2027-03-01"))).toContain("projected: no change stated");
  });

  it("sits below the furnace hall, on the office block's roof in the lower yard", () => {
    // Session 3: the plant steps down a hillside; the office block stands on the lower yard below the hall.
    expect(CAPACITY_ANCHOR).toEqual([MAIN_SHOP.x, MAIN_SHOP.z]);
    expect(CAPACITY_ANCHOR[0]).toBeGreaterThan(HALL.minX);
    expect(CAPACITY_ANCHOR[0]).toBeLessThan(HALL.maxX);
    expect(CAPACITY_ANCHOR[1]).toBeGreaterThan(HALL.maxZ + 6);
    expect(terraceAt(...CAPACITY_ANCHOR)?.id).toBe("lower");
    // The roof the readout sits on is one the plant draws, and it never changes with the hall.
    for (const expansion of ["construction", "installed"] as const) {
      expect(buildPlant({ expansion, cutaway: true }).some(part => part.shape === "gable" && part.x === MAIN_SHOP.x && part.z === MAIN_SHOP.z)).toBe(true);
    }
    // One readout, pinned by the same ground-to-screen mapping as the canvas.
    expect(experienceSource.match(/<CapacityReadout /g)).toHaveLength(1);
    expect(experienceSource).toContain('(mode === "plan" ? groundToPlan : groundToScreen)(CAPACITY_ANCHOR, width, height)');
    expect(experienceSource).toContain('mode === "blender" ? projection?.capacity');
  });
});
