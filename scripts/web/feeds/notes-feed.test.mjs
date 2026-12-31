import { describe, expect, it, vi } from "vitest";
import { createNotesFeed, notesFeedMiddleware } from "./notes-feed.mjs";
import { buildPublicData, publicNote } from "../data/export-public-data.mjs";

const record = { id: "123456789abcde0", title: "Public", markdown: "![Reference](https://pb.tailnet-example.ts.net/pb/api/files/uamy_notes/123456789abcde0/photo.png)", isPublic: true,
  file: ["photo.png", "unused.png"], metadata: { sourceId: "private-local-identity", order: 0, images: ["photo.png"], aliases: { "old.png": "photo.png" }, created: "2026-10-02" }, collectionId: "private-collection-id" };
describe("read-only public Notes feed", () => {
  it("exports resized inline images with dimensions and only note-owned public files", async () => {
    const resized = { ...record, markdown: 'Before\n\n<img src="https://pb.tailnet-example.ts.net/pb/api/files/uamy_notes/123456789abcde0/photo.png" width="480" height="240" alt="Chart" />\n\nAfter', metadata: { ...record.metadata, images: [] } };
    const service = createNotesFeed({ io: { list: async () => [resized], readFile: vi.fn(async () => new Uint8Array([1])) } });
    const [note] = await service.list();
    expect(note.images).toEqual([]);
    expect(note.description).toContain('src="/api/notes/files/123456789abcde0/photo.png" alt="Chart" width="480" height="240"');
    expect(note.description.indexOf("Before")).toBeLessThan(note.description.indexOf("<img"));
    expect(note.description.indexOf("<img")).toBeLessThan(note.description.indexOf("After"));
    expect(JSON.stringify(note)).not.toMatch(/ts\.net|sourceId|collectionId/);
    expect(await service.file(record.id, "photo.png")).toEqual(new Uint8Array([1]));
    expect(await service.file(record.id, "unused.png")).toBeNull();
  });
  it("preserves public HTTP links while stripping actual local paths", () => {
    const links = "[](https://images.nvidia.com/content/includes/gcr/pdf/nvidia-responsible-minerals-policy.pdf)\nhttps://www.iea.org/reports/global-critical-minerals-outlook-2026/executive-summary\nhttp://example.org/reference";
    expect(publicNote({ ...record, markdown: links }).description).toBe(links);
    const paths = publicNote({ ...record, markdown: "C:\\Users\\private\\note.md C:/Users/private/note.md /home/private/note.md file:///Users/private/note.md %APPDATA%\\app\\note.md" }).description;
    expect(paths).toBe(Array(5).fill("[local path]").join(" "));
  });
  it("filters private/deleted records and exposes only referenced public assets", async () => {
    const io = { list: vi.fn(async () => [record, { ...record, id: "private123456789", isPublic: false }, { ...record, id: "deleted123456789", metadata: { deletedAt: "today" } }]), readFile: vi.fn(async () => new Uint8Array([1])) };
    const service = createNotesFeed({ io });
    const notes = await service.list();
    expect(notes).toHaveLength(1);
    expect(JSON.stringify(notes)).not.toMatch(/ts\.net|sourceId|collectionId|private-local/);
    expect(notes[0].images).toEqual(["/api/notes/files/123456789abcde0/photo.png"]);
    expect(await service.file(record.id, "unused.png")).toBeNull();
    expect(await service.file("private123456789", "photo.png")).toBeNull();
    expect(io.readFile).not.toHaveBeenCalled();
    expect(await service.file(record.id, "photo.png")).toEqual(new Uint8Array([1]));
    expect(io.readFile).toHaveBeenCalledWith("uamy_notes", record.id, "photo.png");
  });
  it("refreshes publication changes and fails closed after the cache expires", async () => {
    let time = 0;
    const io = { list: vi.fn().mockResolvedValueOnce([record]).mockResolvedValueOnce([]).mockRejectedValue(new Error("Offline")), readFile: vi.fn() };
    const service = createNotesFeed({ io, now: () => time });
    expect(await service.list()).toHaveLength(1);
    time = 16000; expect(await service.list()).toEqual([]);
    time = 32000; await expect(service.list()).rejects.toThrow("Offline");
  });
  it("rejects writes, query parameters and invalid paths without reaching PocketBase", async () => {
    const service = { list: vi.fn(), file: vi.fn() };
    for (const req of [{ method: "POST", url: "/api/notes" }, { method: "GET", url: "/api/notes?filter=private" }]) {
      const response = { setHeader: vi.fn(), end: vi.fn(), statusCode: 200 };
      notesFeedMiddleware(service)(req, response, vi.fn());
      expect(response.statusCode).toBe(405);
    }
    expect(service.list).not.toHaveBeenCalled(); expect(service.file).not.toHaveBeenCalled();
    for (const url of ["/api/notes/files/../secret.png", "/api/notes/files/123456789abcde0/secret.exe", "/api/notes/anything"]) {
      const response = { setHeader: vi.fn(), end: vi.fn(), statusCode: 200 };
      notesFeedMiddleware(service)({ method: "GET", url }, response, vi.fn());
      await Promise.resolve();
      expect(response.statusCode).toBe(404);
    }
    expect(service.file).not.toHaveBeenCalled();
  });
  it("exports only flagged notes and their referenced images, never their storage metadata", async () => {
    const io = { list: async name => name === "uamy_notes" ? [record, { ...record, id: "private123456789", isPublic: false }] : [], readFile: vi.fn(async () => new Uint8Array([1, 2])), readSeed: () => "{}" };
    const files = await buildPublicData(io, { log() {}, warn() {} });
    const notes = JSON.parse(files.get("data/public/notes.json"));
    expect(notes).toHaveLength(1);
    expect(JSON.stringify(notes)).not.toMatch(/ts\.net|sourceId|collectionId/);
    expect(notes[0].description).toContain("/data/public/files/notes/123456789abcde0/photo.png");
    expect([...files.keys()].filter(path => path.includes("/files/"))).toEqual(["data/public/files/notes/123456789abcde0/photo.png"]);
    expect(publicNote({ ...record, markdown: "file:///Users/private/note C:\\Users\\private\\file.md" }).description).not.toMatch(/file:\/\/|C:\\Users/);
    expect(publicNote({ ...record, markdown: "%APPDATA%\\app\\cache Read this note" }).description).toBe("[local path] Read this note");
  });
});
