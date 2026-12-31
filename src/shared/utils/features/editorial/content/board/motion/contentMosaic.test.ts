import { describe, expect, it } from "vitest";
import { MOSAIC_MAX, mosaicTiles } from "./contentMosaic";

describe("mosaicTiles", () => {
  it("reports nothing to draw for a note with no images", () => {
    expect(mosaicTiles([])).toEqual({ tiles: [], overflow: 0 });
  });

  it("draws a lone image as a single full-bleed tile", () => {
    expect(mosaicTiles(["a.png"])).toEqual({ tiles: ["a.png"], overflow: 0 });
  });

  it("draws every image when the note holds no more than the mosaic fits", () => {
    const images = ["a.png", "b.png", "c.png"];
    expect(mosaicTiles(images)).toEqual({ tiles: images, overflow: 0 });
  });

  it("fills the mosaic exactly at its capacity", () => {
    const images = ["a.png", "b.png", "c.png", "d.png"];
    expect(mosaicTiles(images)).toEqual({ tiles: images, overflow: 0 });
    expect(images).toHaveLength(MOSAIC_MAX);
  });

  it("keeps the leading tiles and counts the rest as overflow", () => {
    expect(mosaicTiles(["a.png", "b.png", "c.png", "d.png", "e.png", "f.png"])).toEqual({
      tiles: ["a.png", "b.png", "c.png", "d.png"],
      overflow: 2,
    });
  });
});
