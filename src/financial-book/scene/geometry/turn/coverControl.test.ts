import { readFileSync } from "node:fs";
import { Box3, OrthographicCamera, Raycaster, Texture, Vector3 } from "three";
import { bookModelLoader } from "../../lifecycle/resources/bookModelLoader";
import { describe, expect, it } from "vitest";
import { COVER_CLOSE_CONTROL, FINANCIAL_BOOK_PAGES } from "../../../edition/state/config";
import { BOOK_CLOSE, FinancialBookSceneController } from "./turnScene";
import { BookReadingCamera, readingFrame } from "../../camera/readingCamera";

/** Use the real mesh/morph data, with image-free materials for a CPU-only check. */
async function model() {
  const original = readFileSync("src/financial-book/assets/financial-book-v7.glb");
  const jsonLength = original.readUInt32LE(12);
  const json = JSON.parse(original.subarray(20, 20 + jsonLength).toString());
  json.materials = json.materials.map((material: { name: string }) => ({ name: material.name, pbrMetallicRoughness: { metallicFactor: 0 } }));
  delete json.images; delete json.textures; delete json.samplers;
  const text = Buffer.from(JSON.stringify(json)), padded = Buffer.alloc(Math.ceil(text.length / 4) * 4, 32); text.copy(padded);
  const bin = original.subarray(20 + jsonLength);
  const bytes = Buffer.alloc(20 + padded.length + bin.length);
  bytes.writeUInt32LE(0x46546c67, 0); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(padded.length, 12); bytes.writeUInt32LE(0x4e4f534a, 16); padded.copy(bytes, 20); bin.copy(bytes, 20 + padded.length);
  return bookModelLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
}

describe("hardcover control and remembered opening with the actual binder geometry", () => {
  it("finishes the original opening before zooming and fits the real V7 paper on either side", async () => {
    const gltf = await model(), textures = new Map(FINANCIAL_BOOK_PAGES.map(page => [page.id, new Texture()]));
    const runtime = new FinancialBookSceneController(gltf, textures, { closed: true });
    const viewport = { width: 390, height: 720 }, reader = new BookReadingCamera(viewport);
    runtime.setClosed(false);
    let lastClosedFrame = 0;
    for (let i = 0; i < 180; i++) {
      runtime.update(1 / 60);
      reader.advance(1 / 60, viewport, "left", runtime.closed, false);
      if (runtime.closed) { lastClosedFrame = i; expect(reader.frame).toEqual(readingFrame(viewport, null)); }
      if (i < lastClosedFrame + 14) expect(reader.frame.x).toBe(0);
    }
    expect(reader.frame.x).toBeLessThan(-1.3);
    for (const [width, height] of [[390, 720], [768, 960], [1024, 700]]) for (const side of ["left", "right"] as const) {
      const { x, halfHeight: half } = readingFrame({ width, height }, side);
      const camera = new OrthographicCamera(-half * width / height, half * width / height, half, -half, 8, 22);
      camera.position.set(x, 14, .9); camera.lookAt(x, .13, 0); camera.updateMatrixWorld();
      const paper = runtime.root.getObjectByName(side === "left" ? "Page_Surface_Left" : "Page_Surface_Right")!;
      const bounds = new Box3().setFromObject(paper);
      expect(bounds.getCenter(new Vector3()).x).toBeCloseTo(x, 2);
      for (const px of [bounds.min.x, bounds.max.x]) for (const py of [bounds.min.y, bounds.max.y]) for (const pz of [bounds.min.z, bounds.max.z]) {
        const point = new Vector3(px, py, pz).project(camera);
        expect(Math.abs(point.x)).toBeLessThan(1); expect(Math.abs(point.y)).toBeLessThan(1);
      }
    }
    runtime.dispose(); textures.forEach(texture => texture.dispose());
  });
  it("keeps a remembered spread through closing and opening, and raycasts the hardcover control", async () => {
    const gltf = await model(), textures = new Map(FINANCIAL_BOOK_PAGES.map(page => [page.id, new Texture()]));
    const runtime = new FinancialBookSceneController(gltf, textures, { initialSpread: 4, closed: true });
    const control = runtime.root.getObjectByName("Book_Close_Control")!;
    expect(runtime.state.frame().settledSpread).toBe(4); expect(control.visible).toBe(false);
    runtime.setClosed(false);
    for (let frame = 0; frame < Math.ceil(BOOK_CLOSE.seconds * 60) + 2; frame++) runtime.update(1 / 60);
    expect(runtime.closed).toBe(false); expect(control.visible).toBe(true);
    runtime.root.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(COVER_CLOSE_CONTROL.x, 10, COVER_CLOSE_CONTROL.z), new Vector3(0, -1, 0));
    expect(ray.intersectObject(runtime.root, true).some(hit => hit.object.parent === control)).toBe(true);
    expect(control.getWorldPosition(new Vector3()).x).toBeCloseTo(COVER_CLOSE_CONTROL.x);
    runtime.setClosed(true);
    for (let frame = 0; frame < 70; frame++) runtime.update(1 / 60);
    expect(runtime.state.frame().settledSpread).toBe(4); expect(control.visible).toBe(false);
    runtime.setClosed(false);
    for (let frame = 0; frame < 70; frame++) runtime.update(1 / 60);
    expect(runtime.state.frame().settledSpread).toBe(4);
    runtime.navigate(5); expect(control.visible).toBe(false); expect(runtime.setClosed(true)).toBe(false);
    runtime.dispose(); textures.forEach(texture => texture.dispose());
  });
});
