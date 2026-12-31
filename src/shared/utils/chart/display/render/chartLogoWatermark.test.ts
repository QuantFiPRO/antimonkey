import { describe, expect, it } from "vitest";
import { maskChartLogoPixels } from "./chartLogoWatermark";

describe("chart logo transparency", () => {
  it("removes the black field, near-black noise and red underline", () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255,
      18, 20, 19, 255,
      240, 5, 10, 255,
      150, 45, 40, 255,
    ]);
    maskChartLogoPixels(pixels);
    expect([pixels[3], pixels[7], pixels[11], pixels[15]]).toEqual([0, 0, 0, 0]);
  });

  it("preserves white mountains and lettering with soft transparent edges", () => {
    const pixels = new Uint8ClampedArray([
      255, 255, 255, 255,
      140, 140, 140, 255,
      255, 255, 255, 0,
    ]);
    maskChartLogoPixels(pixels);
    expect(Array.from(pixels)).toEqual([
      255, 255, 255, 255,
      255, 255, 255, 128,
      255, 255, 255, 0,
    ]);
  });
});
