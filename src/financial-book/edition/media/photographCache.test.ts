import { afterEach, describe, expect, it, vi } from "vitest";
import { readCachedPhotograph, writeCachedPhotograph } from "./photographCache";

/** A minimal Cache Storage: one named cache keyed by request URL. */
function fakeCaches() {
  const entries = new Map<string, string>();
  const cache = {
    match: async (request: Request) => entries.has(request.url) ? new Response(entries.get(request.url)) : undefined,
    put: async (request: Request, response: Response) => { entries.set(request.url, await response.text()); },
    keys: async () => [...entries.keys()].map(url => new Request(url)),
    delete: async (request: Request) => entries.delete(request.url),
  };
  return { entries, storage: { open: async () => cache } };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("prepared photograph cache", () => {
  it("returns exactly the data URI a previous visit stored", async () => {
    const { storage } = fakeCaches();
    vi.stubGlobal("caches", storage);
    const dataUri = "data:image/jpeg;base64,/9j/AAAA";
    expect(await readCachedPhotograph("smelter", "smelter|||1|/assets/a.jpg")).toBeUndefined();
    await writeCachedPhotograph("smelter", "smelter|||1|/assets/a.jpg", dataUri);
    expect(await readCachedPhotograph("smelter", "smelter|||1|/assets/a.jpg")).toBe(dataUri);
    expect(await readCachedPhotograph("smelter", "smelter|||1|/assets/b.jpg")).toBeUndefined();
  });

  it("keeps one entry per photograph and leaves the others", async () => {
    const { entries, storage } = fakeCaches();
    vi.stubGlobal("caches", storage);
    await writeCachedPhotograph("smelter", "old", "data:image/jpeg;base64,AA");
    await writeCachedPhotograph("bell", "bell", "data:image/jpeg;base64,BB");
    await writeCachedPhotograph("smelter", "new", "data:image/jpeg;base64,CC");
    expect(entries.size).toBe(2);
    expect(await readCachedPhotograph("smelter", "old")).toBeUndefined();
    expect(await readCachedPhotograph("smelter", "new")).toBe("data:image/jpeg;base64,CC");
    expect(await readCachedPhotograph("bell", "bell")).toBe("data:image/jpeg;base64,BB");
  });

  it("works without Cache Storage", async () => {
    vi.stubGlobal("caches", undefined);
    await writeCachedPhotograph("smelter", "key", "data:image/jpeg;base64,AA");
    expect(await readCachedPhotograph("smelter", "key")).toBeUndefined();
  });
});
