import { describe, expect, it } from "vitest";
import { FOUNDRY_LEDGER } from "../../../shared/data/foundryLedger";
import { dayTime, reconstruct } from "../../operations/production/model";
import { FINISHES, buildPlant, furnaceDisplay, type Part, type PlantInput } from "./plant";
import { ROUTES, stagePath } from "../../operations/playback/routes/routes";
import { terrainHeight } from "../terrain/layout/layout";
import kitSource from "../scene/render/sceneKit.tsx?raw";

const stateAt = (date: string) => reconstruct(dayTime(date), FOUNDRY_LEDGER);
const shells = (input: PlantInput) => buildPlant(input).filter(part => part.zone === "smelting" && part.shape === "octagon");

describe("installed capacity versus utilization", () => {
  it("shows foundations before commissioning and nine installed vessels after it", () => {
    expect(furnaceDisplay(stateAt("2026-04-30"))).toMatchObject({ phase: "construction", installed: null });
    expect(furnaceDisplay(stateAt("2026-04-30")).vessels.every(vessel => vessel.state === "foundation")).toBe(true);
    const may = furnaceDisplay(stateAt("2026-05-14"));
    expect(may).toMatchObject({ phase: "installed", installed: 9, functionalLines: 3 });
    expect(may.vessels.every(vessel => vessel.state === "installed")).toBe(true);
  });
  it("never reports duty: no vessel is operating and utilization is always undisclosed", () => {
    for (const date of ["2026-01-01", "2026-05-14", "2026-07-31", "2026-08-11", "2026-09-30"]) {
      const display = furnaceDisplay(stateAt(date));
      expect(display.utilization).toBe("undisclosed");
      expect(display.vessels.map(vessel => vessel.state).every(state => state === "foundation" || state === "installed")).toBe(true);
    }
    expect(furnaceDisplay(stateAt("2026-09-30")).functionalLines).toBeNull();
  });
  it("encodes no heat in the plant itself: every vessel is drawn identically", () => {
    // Corrugated roof sheet joined the finishes in Session 3; none of them glows.
    expect(FINISHES).toEqual(["matte", "metal", "roof", "shade"]);
    expect(kitSource).not.toMatch(/emissive/i);
    for (const cutaway of [true, false]) {
      const parts = buildPlant({ expansion: "installed", cutaway });
      expect([...new Set(parts.map(part => part.finish))].every(finish => FINISHES.includes(finish))).toBe(true);
    }
    const crusts = buildPlant({ expansion: "installed", cutaway: true }).filter(part => part.zone === "smelting" && part.color === "#3a3431");
    expect(crusts).toHaveLength(9);
  });
});
describe("plant geometry", () => {
  it("responds to playback: frame and foundations, then nine furnaces under a selective cutaway", () => {
    expect(shells({ expansion: "construction", cutaway: true })).toHaveLength(0);
    expect(shells({ expansion: "installed", cutaway: true })).toHaveLength(9);
    // With the roof on, the hall is a building: furnaces are not drawn inside it.
    expect(shells({ expansion: "installed", cutaway: false })).toHaveLength(0);
  });
  it("is deterministic, finite and positively scaled", () => {
    const input: PlantInput = { expansion: "installed", cutaway: true };
    expect(buildPlant(input)).toEqual(buildPlant(input));
    for (const part of buildPlant(input)) {
      for (const value of [part.x, part.y, part.z, part.ry]) expect(Number.isFinite(value)).toBe(true);
      for (const value of [part.sx, part.sy, part.sz]) expect(value).toBeGreaterThan(0);
    }
  });
  it("leaves every place material waits visible from straight above in cutaway", () => {
    // Anything elevated (roof, truss, duct, belt, crane) over a dwell point would hide the parcel parked there.
    // Heights count from the ground at the dwell point: the yards stand on terraces at different levels.
    const covers = (part: Part, [x, z]: readonly [number, number]) => {
      if (part.y - part.sy / 2 - terrainHeight(x, z) < 2.4 || part.finish === "shade") return false;
      const dx = x - part.x, dz = z - part.z;
      if (!["box", "gable", "wedge", "bag"].includes(part.shape)) return Math.hypot(dx, dz) <= part.sx / 2;
      const lx = dx * Math.cos(part.ry) - dz * Math.sin(part.ry), lz = dx * Math.sin(part.ry) + dz * Math.cos(part.ry);
      return Math.abs(lx) <= part.sx / 2 && Math.abs(lz) <= part.sz / 2;
    };
    for (const [route, legacy] of [["purchased", false], ["purchased", true], ["bolivia", false]] as const) {
      const parts = buildPlant({ expansion: legacy ? "construction" : "installed", cutaway: true });
      for (const stage of ROUTES[route].stages) {
        if (stage.dwellForm === "molten") continue; // melt in a vessel is shown by the vessel itself
        const points = stagePath(stage, legacy).points, end = points[points.length - 1];
        expect(parts.filter(part => covers(part, end)).map(part => `${part.zone}@${part.y.toFixed(1)}`), `${route} ${stage.id} legacy=${legacy}`).toEqual([]);
      }
    }
  });
  it("stays within a small draw-call budget", () => {
    // Session 3 added corrugated roofs (gable, mono and flat), bulk bags and tank domes: still one instanced draw per shape and finish.
    for (const expansion of ["construction", "installed"] as const) for (const cutaway of [true, false]) {
      const groups = new Set(buildPlant({ expansion, cutaway }).map(part => `${part.shape}|${part.finish}`));
      expect(groups.size).toBeLessThanOrEqual(16);
    }
  });
});
