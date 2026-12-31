import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteRecord } from "../../../../shared/support/editing/notes/record/noteRecord";

const network = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: network.fetch }));
vi.mock("@tauri-apps/plugin-fs", () => ({ readFile: vi.fn(async () => new Uint8Array([1, 2, 3])), BaseDirectory: { AppData: 1 } }));
import { createIdea, deleteIdea, loadIdeas, purgeIdeaFiles, restoreIdea, saveOrder, updateIdea } from "../content";
import { setDesktopIntegrations } from "../../integrations";

// These suites exercise the live PocketBase client, as with ANTIMONKEY_PB_URL set.
setDesktopIntegrations({ pocketBaseUrl: "https://pb.example.test/pb" });

let rows: Map<string, NoteRecord>;
let loseMetadata = false;
const sourceId = "10000000-0000-4000-8000-000000000001";
const base: NoteRecord = {
  id: "100000000000400", title: "Original", markdown: "## Evidence", editor: "<h2>Evidence</h2>", isPublic: true,
  created: "2026-10-03T00:00:00Z", updated: "2026-10-03T00:00:00Z", file: ["saved.png"],
  metadata: { version: 1, sourceId, created: "2026-08-01T00:00:00Z", order: 0, images: ["saved.png"], aliases: { "legacy.png": "saved.png" } },
};

beforeEach(() => {
  loseMetadata = false; rows = new Map([[base.id, structuredClone(base)]]); network.fetch.mockReset();
  network.fetch.mockImplementation(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const id = path.split("/").pop()!;
    if (!init?.method || init.method === "GET") return Response.json({ items: [...rows.values()], totalPages: 1 });
    if (init.method === "DELETE") { rows.delete(id); return new Response(null, { status: 204 }); }
    let data: Record<string, unknown>;
    const uploads: string[] = [];
    let appendFiles = false;
    if (init.body instanceof FormData) {
      data = {};
      for (const [key, value] of init.body.entries()) {
        if (key === "file" || key === "file+") { uploads.push(`uploaded_${uploads.length}.png`); appendFiles = key === "file+"; }
        else if (key === "metadata") data[key] = JSON.parse(String(value));
        else if (key === "isPublic") data[key] = value === "true";
        else data[key] = value;
      }
    } else data = JSON.parse(String(init.body));
    const recordId = String(data.id ?? id);
    const previous = rows.get(recordId);
    const next = { ...base, ...previous, ...data, id: recordId, file: uploads.length ? [...(appendFiles ? previous?.file ?? [] : []), ...uploads] : previous?.file ?? [] } as NoteRecord;
    if (loseMetadata) next.metadata = null;
    rows.set(recordId, next);
    return Response.json(next);
  });
});

describe("PocketBase Notes desktop storage", () => {
  it("uploads a newly resized local image once and rewrites its HTML source after save", async () => {
    const all = await loadIdeas();
    const next = await updateIdea(all, sourceId, { text: "Edited", description: '<img src="asset://localhost/content/images/new.png" width="480" height="240" />' });
    expect(next?.[0].description).toContain('/uploaded_0.png" alt="" width="480" height="240"');
    expect(rows.get(base.id)?.file).toEqual(["saved.png", "uploaded_0.png"]);
    expect(network.fetch.mock.calls.filter(([, init]) => init?.body instanceof FormData)).toHaveLength(1);
  });
  it("retains original files and inline dimensions when attachments become authored document media", async () => {
    const all = await loadIdeas();
    const markdown = `Before\n\n<img src="${all[0].images![0]}" width="480" height="240" />\n\nAfter`;
    await updateIdea(all, sourceId, { text: "Edited", description: markdown, images: { keep: [], add: [] } });
    expect(rows.get(base.id)?.file).toEqual(["saved.png"]);
    expect(rows.get(base.id)?.metadata?.images).toEqual([]);
    expect(rows.get(base.id)?.markdown).toBe(markdown);
    expect(rows.get(base.id)?.editor).toContain('width="480" height="240"');
    const [loaded] = await loadIdeas();
    expect(loaded.description).toBe(markdown);
    expect(loaded.images).toBeUndefined();
  });
  it("creates explicitly public notes and preserves layout/publication through subsequent saves", async () => {
    const all = await loadIdeas();
    const next = await createIdea(all, "Public note", "**Published**", undefined, true);
    expect(next[0].isPublic).toBe(true);
    const record = [...rows.values()].find(row => row.title === "Public note")!;
    expect(record.isPublic).toBe(true);
    await saveOrder(next.map((idea, index) => ({ ...idea, row: index * 4 + 1, col: 1, size: "6x4" })));
    expect(rows.get(record.id)?.metadata).toMatchObject({ row: 1, col: 1, size: "6x4" });
    expect(rows.get(record.id)?.isPublic).toBe(true);
  });
  it("loads original dates and cloud images, excluding pending deletions", async () => {
    rows.set("200000000000400", { ...base, id: "200000000000400", metadata: { ...base.metadata!, sourceId: "20000000-0000-4000-8000-000000000001", deletedAt: "2026-10-03T00:00:00Z" } });
    const ideas = await loadIdeas();
    expect(ideas).toHaveLength(1);
    expect(ideas[0]).toMatchObject({ id: sourceId, created: "2026-08-01T00:00:00Z", isPublic: true });
    expect(ideas[0].images?.[0]).toContain("/api/files/uamy_notes/100000000000400/saved.png");
  });
  it("does not turn a server failure into an empty notebook", async () => {
    network.fetch.mockResolvedValue(new Response(null, { status: 403 }));
    await expect(loadIdeas()).rejects.toThrow("PocketBase 403");
  });
  it("creates text and lossless Markdown through PocketBase and verifies the returned fields", async () => {
    const all = await loadIdeas();
    const next = await createIdea(all, "New title", "**Strong** body");
    const record = [...rows.values()].find(row => row.title === "New title")!;
    expect(record.markdown).toBe("**Strong** body");
    expect(record.editor).toContain("<strong>Strong</strong>");
    expect(record.isPublic).toBe(false);
    expect(next[0].text).toBe("New title");
    loseMetadata = true;
    await expect(createIdea(next, "Rejected", "Keep this draft")).rejects.toThrow("did not preserve all note fields");
  });
  it("preserves the first image when appending another and uses multipart without a manual boundary", async () => {
    const all = await loadIdeas();
    const next = await updateIdea(all, sourceId, { text: "Edited", description: "Updated", images: { keep: all[0].images!, add: [{ name: "saved.png", mime: "image/png", kind: "image", bytes: new Uint8Array([1, 2, 3]) }] } });
    expect(next?.[0].images).toHaveLength(2);
    expect(next?.[0].images?.[0]).toBe(all[0].images?.[0]);
    expect(next?.[0].images?.[1]).toContain("uploaded_0.png");
    const uploadCall = network.fetch.mock.calls.find(([, init]) => init?.body instanceof FormData)!;
    expect(uploadCall[1].headers).toBeUndefined();
    expect(uploadCall[1].body.has("file+")).toBe(true);
    expect(rows.get(base.id)?.metadata?.images).toEqual(["saved.png", "uploaded_0.png"]);
  });
  it("unpublishes during the undo window and restores the original note and files without recreating attachments", async () => {
    const all = await loadIdeas();
    expect(await deleteIdea(all, sourceId, true)).toEqual([]);
    expect(rows.get(base.id)?.isPublic).toBe(false);
    expect(rows.get(base.id)?.metadata?.deletedAt).toBeTruthy();
    const restored = await restoreIdea([], all[0], 0);
    expect(restored[0].images).toEqual(all[0].images);
    expect(rows.get(base.id)?.metadata?.deletedAt).toBeUndefined();
    expect(rows.get(base.id)?.isPublic).toBe(true);
    await purgeIdeaFiles(all[0]);
    expect(rows.has(base.id)).toBe(true);
    await deleteIdea(restored, sourceId, true);
    await purgeIdeaFiles(all[0]);
    expect(rows.has(base.id)).toBe(false);
  });
  it("saves layout only without altering note content or publication", async () => {
    const all = await loadIdeas();
    await saveOrder([{ ...all[0], row: 8, col: 3, size: "3x4" }]);
    expect(rows.get(base.id)?.metadata).toMatchObject({ row: 8, col: 3, size: "3x4" });
    expect(rows.get(base.id)?.markdown).toBe(base.markdown);
    expect(rows.get(base.id)?.isPublic).toBe(true);
    const patch = network.fetch.mock.calls.find(([, init]) => init?.method === "PATCH")!;
    expect(Object.keys(JSON.parse(patch[1].body))).toEqual(["metadata"]);
  });
});
