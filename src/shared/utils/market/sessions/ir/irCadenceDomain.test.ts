import { describe, expect, it } from "vitest";
import { cadenceAxisKeys, cadenceFraction } from "./irCadenceDomain";

describe("IR cadence selected-range alignment", () => {
  it("keeps one year of actual observations narrower on a 10Y domain than a 5Y domain", () => {
    const first = "2025-09-23";
    const last = "2026-09-23";
    const five = cadenceFraction(last, "2021-09-23", last) - cadenceFraction(first, "2021-09-23", last);
    const ten = cadenceFraction(last, "2016-09-23", last) - cadenceFraction(first, "2016-09-23", last);
    expect(five).toBeGreaterThan(.18);
    expect(ten).toBeLessThan(.11);
    expect(ten).toBeLessThan(five);
  });
  it("labels the complete domain even when observations cover only its end", () => {
    expect(cadenceAxisKeys("2016-09-23", "2026-09-23")[0]).toBe("2016-09-23");
    expect(cadenceAxisKeys("2016-09-23", "2026-09-23").at(-1)).toBe("2026-09-23");
  });
});
