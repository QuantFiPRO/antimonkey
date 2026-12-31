import { describe, expect, it } from "vitest";
import { DLA_ESTIMATED_INGOT_LB, DLA_SCENARIO_ASSUMPTIONS, dlaMonthlyRequirements } from "./dlaScenario";

describe("DLA acceleration requirements", () => {
  it("compares the same contract estimate in both windows without converting the dollar ceiling", () => {
    const twoYears = dlaMonthlyRequirements(24), fiveYears = dlaMonthlyRequirements(60);
    expect(twoYears.ingotLb * 24).toBe(DLA_ESTIMATED_INGOT_LB);
    expect(fiveYears.ingotLb * 60).toBe(DLA_ESTIMATED_INGOT_LB);
    expect(twoYears.ingotLb / fiveYears.ingotLb).toBeCloseTo(2.5);
    expect(Math.round(twoYears.loadEquivalents)).toBe(7);
  });

  it("allows separately for concentration, refining, utilization and product allocation", () => {
    const pace = dlaMonthlyRequirements(24);
    expect(pace.oreOnlyLb * 0.10 * 0.80).toBeCloseTo(pace.smelterFeedSbLb);
    expect(pace.smelterFeedSbLb * 0.90).toBeCloseTo(pace.ingotLb * 0.9965);
    expect(pace.finishedCapacityLb * 0.80 * 0.80).toBeCloseTo(pace.ingotLb);
    const lowerRecovery = dlaMonthlyRequirements(24, { ...DLA_SCENARIO_ASSUMPTIONS, flotationRecovery: 0.70 });
    expect(lowerRecovery.oreOnlyLb).toBeGreaterThan(pace.oreOnlyLb);
    expect(lowerRecovery.smelterFeedSbLb).toBe(pace.smelterFeedSbLb);
  });
});
