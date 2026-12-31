import { describe, expect, it } from "vitest";
import { activeIndicators, indicatorAvailability } from "./indicatorAvailability";

describe("chart indicator availability", () => {
  it("depends on series length, not timeframe", () => {
    expect(indicatorAvailability(15)).toEqual({ rsi: false, bb: false });
    expect(indicatorAvailability(16)).toEqual({ rsi: true, bb: false });
    expect(indicatorAvailability(21)).toEqual({ rsi: true, bb: true });
  });

  it("keeps a user's selection when switching between insufficient and sufficient windows", () => {
    const enabled = new Set(["rsi", "bb"]);
    expect(activeIndicators(enabled, 12)).toEqual({ rsi: false, bb: false });
    expect(activeIndicators(enabled, 64)).toEqual({ rsi: true, bb: true });
    expect([...enabled]).toEqual(["rsi", "bb"]);
  });
});
