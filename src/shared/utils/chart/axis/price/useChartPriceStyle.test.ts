import { describe, expect, it } from "vitest";
import { savedChartPriceStyle } from "./useChartPriceStyle";

describe("saved Dashboard chart presentation", () => {
  it("defaults to Gradient while honoring valid saved alternatives", () => {
    for (const value of [null, "", "invalid", "gradient"]) expect(savedChartPriceStyle(value)).toBe("gradient");
    expect(savedChartPriceStyle("line")).toBe("line");
    expect(savedChartPriceStyle("candles")).toBe("candles");
  });
});
