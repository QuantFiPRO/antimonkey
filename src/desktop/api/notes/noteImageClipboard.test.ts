import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { readFile, BaseDirectory } from "@tauri-apps/plugin-fs";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { copyNoteImage, loadNoteImage, localNoteImageName } from "./noteImageClipboard";
import { setDesktopIntegrations } from "../integrations";

const POCKETBASE_URL = "https://pb.example.test/pb";
setDesktopIntegrations({ pocketBaseUrl: POCKETBASE_URL });

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: vi.fn() }));
vi.mock("@tauri-apps/api/path", () => ({ appDataDir: vi.fn(async () => "C:\\Users\\Tester\\AppData\\Roaming\\app.antimonkey.desktop\\") }));
vi.mock("@tauri-apps/plugin-fs", () => ({ readFile: vi.fn(), BaseDirectory: { AppData: 14 } }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isTauri).mockReturnValue(true);
  vi.stubGlobal("window", { location: new URL("http://localhost:1420/") });
  vi.stubGlobal("navigator", {});
});
afterEach(() => vi.unstubAllGlobals());

describe("desktop image sources and clipboard bridge", () => {
  it("reads only a generated filename within the existing AppData Notes image scope", async () => {
    vi.mocked(readFile).mockResolvedValue(new Uint8Array([1, 2, 3]));
    const blob = await loadNoteImage("original.png");
    expect(readFile).toHaveBeenCalledWith("content/images/original.png", { baseDir: BaseDirectory.AppData });
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual([1, 2, 3]);
    expect(blob.type).toBe("image/png");
  });
  it("resolves encoded local asset URLs but rejects private files, traversal and foreign folders", async () => {
    const local = "C:/Users/Tester/AppData/Roaming/app.antimonkey.desktop/content/images/original.png";
    for (const origin of ["asset://localhost/", "http://asset.localhost/", "https://asset.localhost/"]) {
      expect(await localNoteImageName(origin + encodeURIComponent(local))).toBe("original.png");
    }
    for (const path of ["C:/Windows/secret.png", "C:/Users/Tester/AppData/Roaming/app.antimonkey.desktop/content/files/secret.png", "C:/Users/Tester/AppData/Roaming/app.antimonkey.desktop/content/images/../secret.png"]) {
      await expect(localNoteImageName("http://asset.localhost/" + encodeURIComponent(path))).rejects.toThrow();
    }
    for (const source of ["../secret.png", "C:\\secret.png", "file:///C:/secret.png", "javascript:alert(1)"]) {
      await expect(loadNoteImage(source)).rejects.toThrow("not supported");
    }
    expect(readFile).not.toHaveBeenCalled();
  });
  it("uses the existing desktop HTTP client for app-provided image URLs", async () => {
    vi.mocked(tauriFetch).mockResolvedValue(new Response(new Blob(["png"], { type: "image/png" })));
    const url = `${POCKETBASE_URL}/api/files/notes/record/image.png`;
    expect((await loadNoteImage(url)).type).toBe("image/png");
    expect(tauriFetch).toHaveBeenCalledWith(url);
  });
  it("downloads external images through the restricted native GET command", async () => {
    vi.mocked(invoke).mockResolvedValue(new TextEncoder().encode("image/png\npng").buffer);
    const url = "https://example.com/image.png";
    const blob = await loadNoteImage(url);
    expect(blob.type).toBe("image/png");
    expect(await blob.text()).toBe("png");
    expect(invoke).toHaveBeenCalledWith("download_note_image", { url });
    expect(tauriFetch).not.toHaveBeenCalled();
  });
  it("passes actual encoded image bytes to the native image command", async () => {
    vi.mocked(readFile).mockResolvedValue(new Uint8Array([137, 80, 78, 71]));
    vi.mocked(invoke).mockResolvedValue(undefined);
    await copyNoteImage("original.png");
    expect(invoke).toHaveBeenCalledWith("copy_note_image", { png: [137, 80, 78, 71] });
  });
  it("uses browser fetch for relative application URLs and reports CORS/load failures", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const fetchImage = vi.fn().mockResolvedValue(new Response(new Blob(["png"], { type: "image/png" })));
    vi.stubGlobal("fetch", fetchImage);
    await loadNoteImage("/api/notes/files/record/image.png");
    expect(fetchImage).toHaveBeenCalledWith("http://localhost:1420/api/notes/files/record/image.png");
    fetchImage.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(loadNoteImage("https://example.com/image.png")).rejects.toThrow("server may block");
    fetchImage.mockResolvedValue(new Response("missing", { status: 404 }));
    await expect(loadNoteImage("https://example.com/image.png")).rejects.toThrow("404");
    fetchImage.mockResolvedValue(new Response("html", { headers: { "content-type": "text/html" } }));
    await expect(loadNoteImage("https://example.com/image.png")).rejects.toThrow("did not return an image");
  });
});
