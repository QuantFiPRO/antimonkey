import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compressGlb, decompressGlb, glbContentSha256, isMeshoptCompressed, readGlb } from "./meshopt-glb.mjs";

const tracked = readFileSync("src/financial-book/assets/financial-book-v7.glb");
const manifest = JSON.parse(readFileSync("src/financial-book/assets/financial-book-v7.manifest.json", "utf8"));

describe("lossless meshopt packaging of the book GLB", () => {
  it("ships compressed and decodes to the content recorded from Blender's export", async () => {
    expect(isMeshoptCompressed(readGlb(tracked).json)).toBe(true);
    expect(tracked.length).toBe(manifest.bytes);
    expect(await glbContentSha256(tracked)).toBe(manifest.contentSha256);
  });

  it("decodes to a plain GLB that re-packs to the same content, with images left raw", async () => {
    const plain = await decompressGlb(tracked);
    expect(isMeshoptCompressed(readGlb(plain).json)).toBe(false);
    const repacked = await compressGlb(plain);
    expect(repacked.length).toBe(tracked.length);
    expect(await glbContentSha256(repacked)).toBe(manifest.contentSha256);
    const { json } = readGlb(tracked);
    for (const image of json.images) expect(json.bufferViews[image.bufferView].extensions).toBeUndefined();
  });

  it("refuses to compress twice", async () => {
    await expect(compressGlb(tracked)).rejects.toThrow("already meshopt-compressed");
  });
});
