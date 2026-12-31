import { afterEach, describe, expect, it, vi } from "vitest";
import { loadBookArtwork } from "./loadArtwork";

afterEach(() => vi.unstubAllGlobals());

describe("resident private book artwork", () => {
  it("does no request until needed, embeds exact bytes for SVG and shares repeated loads", async () => {
    const fetcher = vi.fn(async () => new Response(new Blob(["original image bytes"], { type: "image/jpeg" })));
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("FileReader", class {
      result = "";
      onload?: () => void;
      async readAsDataURL(blob: Blob) {
        this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString("base64")}`;
        this.onload?.();
      }
    });
    expect(fetcher).not.toHaveBeenCalled();
    const first = loadBookArtwork("/assets/private-cover-1.jpg");
    expect(loadBookArtwork("/assets/private-cover-1.jpg")).toBe(first);
    expect(await first).toBe(`data:image/jpeg;base64,${Buffer.from("original image bytes").toString("base64")}`);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await loadBookArtwork(undefined)).toBeUndefined();
    expect(await loadBookArtwork("data:image/png;base64,AA==")).toBe("data:image/png;base64,AA==");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("leaves the metadata fallback usable and retries failed optional artwork", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetcher);
    expect(await loadBookArtwork("/assets/missing-cover.jpg")).toBeUndefined();
    expect(await loadBookArtwork("/assets/missing-cover.jpg")).toBeUndefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
