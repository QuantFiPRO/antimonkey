import { describe, expect, it } from "vitest";
import { fitSpotlightToImage, isSingleImageNote } from "./singleImage";

describe("isSingleImageNote", () => {
  it("is true for one stored image, with or without a title", () => {
    expect(isSingleImageNote({ images: ["a.png"] })).toBe(true);
    expect(isSingleImageNote({ image: "a.png", images: ["a.png"] })).toBe(true);
  });
  it("is true for one inline picture and nothing else", () => {
    expect(isSingleImageNote({ description: '<img src="a.png" alt="" width="300" />' })).toBe(true);
    expect(isSingleImageNote({ description: "![chart](a.png)" })).toBe(true);
  });
  it("is false once there is prose, a second picture or an attachment", () => {
    expect(isSingleImageNote({ images: ["a.png"], description: "A caption paragraph." })).toBe(false);
    expect(isSingleImageNote({ images: ["a.png", "b.png"] })).toBe(false);
    expect(isSingleImageNote({ description: "![](a.png) ![](b.png)" })).toBe(false);
    expect(isSingleImageNote({ images: ["a.png"], attachment: { kind: "csv", file: "x", name: "x", mime: "text/csv" } })).toBe(false);
    expect(isSingleImageNote({ description: "just words" })).toBe(false);
  });
});

describe("fitSpotlightToImage", () => {
  const limit = { width: 1280, height: 860 };
  it("wraps a small picture tightly, enlarged at most twofold", () => {
    const fit = fitSpotlightToImage({ width: 200, height: 150 }, limit, false);
    expect(fit.imageWidth).toBe(400);
    expect(fit.width).toBe(448);
    expect(fit.height).toBe(348);
  });
  it("shrinks a large picture to the window and keeps its aspect ratio", () => {
    const fit = fitSpotlightToImage({ width: 4000, height: 3000 }, limit, true);
    expect(fit.height).toBeLessThanOrEqual(limit.height);
    expect(fit.width).toBeLessThanOrEqual(limit.width);
    expect(Math.abs(fit.imageWidth / (fit.height - 48 - 56) - 4 / 3)).toBeLessThan(0.02);
  });
  it("never goes below a usable panel", () => {
    const fit = fitSpotlightToImage({ width: 20, height: 20 }, limit, false);
    expect(fit.width).toBe(380);
    expect(fit.height).toBe(240);
  });
});
