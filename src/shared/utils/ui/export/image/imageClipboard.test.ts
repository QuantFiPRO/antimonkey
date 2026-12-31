import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clipboardPng, writeImageClipboard, MAX_CLIPBOARD_IMAGE_PIXELS } from "./imageClipboard";

afterEach(() => vi.unstubAllGlobals());

describe("image clipboard bytes", () => {
  let write: ReturnType<typeof vi.fn>;
  let item: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    write = vi.fn(async (items: { data: Record<string, Promise<Blob>> }[]) => { await items[0].data["image/png"]; });
    item = vi.fn(function (this: { data: Record<string, Promise<Blob>> }, data: Record<string, Promise<Blob>>) { this.data = data; });
    vi.stubGlobal("navigator", { clipboard: { write, writeText: vi.fn() } });
    vi.stubGlobal("ClipboardItem", item);
  });
  it("starts an actual image/png ClipboardItem write during the click before the image resolves", async () => {
    let resolve!: (blob: Blob) => void;
    const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
    const pending = new Promise<Blob>(done => { resolve = done; });
    const operation = writeImageClipboard(() => pending);
    expect(write).toHaveBeenCalledOnce();
    expect(item).toHaveBeenCalledWith({ "image/png": pending });
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    resolve(png);
    await operation;
    expect(await write.mock.calls[0][0][0].data["image/png"]).toBe(png);
  });
  it("reuses image bytes for native fallback after browser permission failure", async () => {
    write.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    const load = vi.fn().mockResolvedValue(new Blob(["pixels"], { type: "image/png" }));
    const nativeWrite = vi.fn().mockResolvedValue(undefined);
    await writeImageClipboard(load, nativeWrite);
    expect(load).toHaveBeenCalledOnce();
    expect(nativeWrite).toHaveBeenCalledWith(await load.mock.results[0].value);
  });
  it("reports permission, unsupported-browser, fetch and native failures", async () => {
    write.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    await expect(writeImageClipboard(async () => new Blob(["pixels"]))).rejects.toThrow("Clipboard access was denied");
    vi.stubGlobal("ClipboardItem", undefined);
    const load = vi.fn();
    await expect(writeImageClipboard(load)).rejects.toThrow("not supported");
    expect(load).not.toHaveBeenCalled();
    await expect(writeImageClipboard(async () => { throw new Error("Image request failed (404)."); }, vi.fn())).rejects.toThrow("404");
    await expect(writeImageClipboard(async () => new Blob(["pixels"]), vi.fn().mockRejectedValue(new Error("clipboard busy")))).rejects.toThrow("clipboard busy");
  });
});

describe("clipboard PNG conversion", () => {
  it("preserves an original PNG without re-encoding", async () => {
    const png = new Blob(["png"], { type: "image/png" });
    expect(await clipboardPng(png)).toBe(png);
  });
  it("converts at original dimensions, preserves alpha and cleans bitmap/canvas resources", async () => {
    const png = new Blob(["converted"], { type: "image/png" });
    const bitmap = { width: 1920, height: 1080, close: vi.fn() };
    const context = { drawImage: vi.fn() };
    const canvas = { width: 0, height: 0, getContext: vi.fn(() => context), toBlob: vi.fn((done: (blob: Blob) => void) => {
      expect(canvas.width).toBe(1920); expect(canvas.height).toBe(1080); done(png);
    }) };
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });
    expect(await clipboardPng(new Blob(["jpeg"], { type: "image/jpeg" }))).toBe(png);
    expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1920, 1080);
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/png");
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });
  it("cleans resources on conversion failure and refuses oversized images without downscaling", async () => {
    const bitmap = { width: 2, height: 2, close: vi.fn() };
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (done: (blob: null) => void) => done(null) };
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.stubGlobal("document", { createElement: () => canvas });
    await expect(clipboardPng(new Blob(["jpeg"], { type: "image/jpeg" }))).rejects.toThrow("convert");
    expect(bitmap.close).toHaveBeenCalledOnce();
    bitmap.width = MAX_CLIPBOARD_IMAGE_PIXELS;
    await expect(clipboardPng(new Blob(["jpeg"], { type: "image/jpeg" }))).rejects.toThrow("original dimensions");
    expect(bitmap.close).toHaveBeenCalledTimes(2);
  });
});
