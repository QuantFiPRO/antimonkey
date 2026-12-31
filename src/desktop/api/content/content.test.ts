import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContentIdea } from "../../../shared/support/model/types";

const fs = vi.hoisted(() => ({
  writeFile: vi.fn(async (_path: string, _bytes: Uint8Array, _opts?: unknown) => {}),
  writeTextFile: vi.fn(async (_path: string, _contents: string, _opts?: unknown) => {}),
  remove: vi.fn(async (_path: string, _opts?: unknown) => {}),
  mkdir: vi.fn(async (_path: string, _opts?: unknown) => {}),
  exists: vi.fn(async (_path: string, _opts?: unknown) => true),
  readTextFile: vi.fn(async (_path: string, _opts?: unknown) => "[]"),
  readFile: vi.fn(async (_path: string, _opts?: unknown) => new Uint8Array()),
  readDir: vi.fn(async (_path: string, _opts?: unknown) => []),
}));

function ideasIndexWrite(): string {
  const call = [...fs.writeTextFile.mock.calls].reverse().find(([path]) => String(path) === "content/ideas.json");
  return String(call?.[1] ?? "");
}

vi.mock("@tauri-apps/plugin-fs", () => ({
  ...fs,
  BaseDirectory: { AppData: 1 },
}));
vi.mock("@tauri-apps/api/path", () => ({ appDataDir: vi.fn(async () => "C:/app-data") }));
vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (path: string) => path }));

import { createIdea, ideaImages, loadIdeas, migrateMarkdownAttachments, restoreIdea, saveOrder, setIdeaSize, setPinned, updateIdea } from "./storage/contentLocal";

describe("Content image attachments", () => {
  beforeEach(() => {
    Object.values(fs).forEach((mock) => mock.mockClear());
  });

  it("keeps the saved image and appends a newly attached image", async () => {
    const idea: ContentIdea = {
      id: "note-1",
      text: "Reference shots",
      image: "existing.png",
      created: "2026-09-15T00:00:00.000Z",
    };

    const result = await updateIdea([idea], idea.id, {
      text: idea.text,
      description: "",
      images: {
        keep: ["existing.png"],
        add: [{ kind: "image", bytes: new Uint8Array([1, 2, 3]), mime: "image/png", name: "second.png" }],
      },
    });

    expect(result).not.toBeNull();
    expect(ideaImages(result![0])).toHaveLength(2);
    expect(ideaImages(result![0])[0]).toBe("existing.png");
    expect(result![0].image).toBeUndefined();
    expect(fs.writeFile).toHaveBeenCalledOnce();
    expect(fs.remove).not.toHaveBeenCalledWith("content/images/existing.png", expect.anything());

    const saved = JSON.parse(ideasIndexWrite()) as ContentIdea[];
    expect(saved[0].images).toEqual(ideaImages(result![0]));
  });
});

describe("Content card sizes", () => {
  beforeEach(() => {
    Object.values(fs).forEach((mock) => mock.mockClear());
  });

  it("persists a selected preset and clears the field when restored to standard", async () => {
    const idea: ContentIdea = { id: "note-1", text: "A note", created: "2026-09-15T00:00:00.000Z" };

    const wide = await setIdeaSize([idea], idea.id, "wide");
    expect(wide?.[0].size).toBe("wide");

    const standard = await setIdeaSize(wide!, idea.id, "standard");
    expect(standard?.[0].size).toBeUndefined();
    expect(JSON.parse(ideasIndexWrite())[0].size).toBeUndefined();
  });

  it("persists a dragged span and clears the field when dragged back to the default", async () => {
    const idea: ContentIdea = { id: "note-1", text: "A note", created: "2026-09-15T00:00:00.000Z" };

    const dragged = await setIdeaSize([idea], idea.id, "3x7");
    expect(dragged?.[0].size).toBe("3x7");

    const restored = await setIdeaSize(dragged!, idea.id, "6x4");
    expect(restored?.[0].size).toBeUndefined();
    expect(JSON.parse(ideasIndexWrite())[0].size).toBeUndefined();
  });
});

describe("Content board positions", () => {
  beforeEach(() => { Object.values(fs).forEach((mock) => mock.mockClear()); });
  const note = (id: string, row: number, col: number): ContentIdea => ({
    id, text: id, row, col, size: "4x4", created: "2026-10-02T00:00:00Z",
  });

  it("saves and reloads exact rows and columns", async () => {
    const notes = [note("heisenburg", 6, 1), note("diffusion", 6, 5)];
    await saveOrder(notes);
    fs.readTextFile.mockResolvedValueOnce(ideasIndexWrite());
    expect(await loadIdeas()).toEqual(notes);
  });

  it("grows a card by moving only cards its new shape intersects", async () => {
    const original = [note("left", 1, 1), note("right", 1, 5), note("separate", 5, 9)];
    const next = await setIdeaSize(original, "left", "8x4");
    expect(next?.[0]).toMatchObject({ row: 1, col: 1, size: "8x4" });
    expect(next?.[1]).toMatchObject({ row: 5, col: 5 });
    expect(next?.[2]).toEqual(original[2]);
    expect(JSON.parse(ideasIndexWrite())[1]).toMatchObject({ row: 5, col: 5 });
  });

  it("pins an arranged note at the top while preserving an independent column", async () => {
    const original = [note("top", 1, 1), note("separate", 1, 9), note("held", 5, 1)];
    const next = await setPinned(original, "held", true);
    expect(next?.find((idea) => idea.id === "held")).toMatchObject({ row: 1, col: 1, pinned: true });
    expect(next?.find((idea) => idea.id === "top")?.row).toBe(5);
    expect(next?.find((idea) => idea.id === "separate")).toEqual(original[1]);
  });

  it("adds a visible new note at the top of an arranged board", async () => {
    const original = [note("left", 1, 1), note("right", 1, 9)];
    const next = await createIdea(original, "new", "");
    expect(next?.[0]).toMatchObject({ text: "new", row: 1, col: 1 });
    expect(next?.find((idea) => idea.id === "left")?.row).toBe(5);
    expect(next?.find((idea) => idea.id === "right")).toEqual(original[1]);
  });

  it("undoes a deletion into its saved slot and resolves a newly occupied slot", async () => {
    const restored = note("restore", 5, 1);
    const original = [note("new-occupant", 5, 1), note("separate", 5, 9)];
    const next = await restoreIdea(original, restored, 0);
    expect(next?.[0]).toEqual(restored);
    expect(next?.find((idea) => idea.id === "new-occupant")?.row).toBe(9);
    expect(next?.find((idea) => idea.id === "separate")).toEqual(original[1]);
  });
});

describe("public flag", () => {
  beforeEach(() => {
    Object.values(fs).forEach((mock) => mock.mockClear());
  });

  it("persists isPublic and drops it when the note is made private again", async () => {
    const idea: ContentIdea = { id: "note-1", text: "A note", created: "2026-09-15T00:00:00.000Z" };
    const published = await updateIdea([idea], idea.id, { text: idea.text, description: "hello", isPublic: true });
    expect(published?.[0].isPublic).toBe(true);
    expect(JSON.parse(ideasIndexWrite())[0].isPublic).toBe(true);

    const hidden = await updateIdea(published!, idea.id, { text: idea.text, description: "hello", isPublic: false });
    expect(hidden?.[0].isPublic).toBeUndefined();
    expect(JSON.parse(ideasIndexWrite())[0].isPublic).toBeUndefined();
  });
});

describe("Markdown attachment migration", () => {
  beforeEach(() => {
    Object.values(fs).forEach((mock) => mock.mockClear());
  });

  const withMarkdown = (): ContentIdea => ({
    id: "note-1",
    text: "Checklist",
    attachment: { kind: "markdown", file: "abc.md", name: "sheet.md", mime: "text/markdown", preview: "# Sheet" },
    created: "2026-09-15T00:00:00.000Z",
  });

  it("moves the file's markdown into the note body and drops the attachment", async () => {
    fs.readTextFile.mockResolvedValueOnce("# Sheet\n\nthe whole document");
    const next = await migrateMarkdownAttachments([withMarkdown()]);
    expect(next[0].description).toBe("# Sheet\n\nthe whole document");
    expect(next[0].attachment).toBeUndefined();
    expect(next[0].text).toBe("Checklist");
  });

  it("keeps any body the note already had, with the document below it", async () => {
    fs.readTextFile.mockResolvedValueOnce("# Sheet");
    const idea = { ...withMarkdown(), description: "my own notes" };
    const next = await migrateMarkdownAttachments([idea]);
    expect(next[0].description).toBe("my own notes\n\n# Sheet");
  });

  it("copies the index and the document aside before deleting anything", async () => {
    fs.readTextFile.mockResolvedValueOnce("# Sheet");
    await migrateMarkdownAttachments([withMarkdown()]);
    const backups = fs.writeTextFile.mock.calls.filter(([path]) => String(path).includes("backup-"));
    expect(backups.some(([path]) => String(path).endsWith("ideas.json"))).toBe(true);
    expect(backups.some(([path]) => String(path).endsWith("abc.md"))).toBe(true);
    // the copy has to be on disk before the original goes
    expect(Math.min(...fs.writeTextFile.mock.invocationCallOrder))
      .toBeLessThan(fs.remove.mock.invocationCallOrder[0]);
  });

  it("deletes the migrated document once it is inlined", async () => {
    fs.readTextFile.mockResolvedValueOnce("# Sheet");
    await migrateMarkdownAttachments([withMarkdown()]);
    expect(fs.remove.mock.calls.some(([path]) => String(path).includes("abc.md"))).toBe(true);
  });

  it("leaves the note and its file alone when the document cannot be read", async () => {
    fs.readTextFile.mockRejectedValueOnce(new Error("gone"));
    const next = await migrateMarkdownAttachments([withMarkdown()]);
    expect(next[0].attachment?.kind).toBe("markdown");
    expect(next[0].description).toBeUndefined();
    expect(fs.remove).not.toHaveBeenCalled();
  });

  it("does not touch CSV attachments", async () => {
    const csv: ContentIdea = {
      id: "note-2",
      text: "Table",
      attachment: { kind: "csv", file: "d.csv", name: "d.csv", mime: "text/csv" },
      created: "2026-09-15T00:00:00.000Z",
    };
    const next = await migrateMarkdownAttachments([csv]);
    expect(next[0]).toBe(csv);
    expect(fs.remove).not.toHaveBeenCalled();
  });

  it("returns the same list and writes nothing when there is nothing to migrate", async () => {
    const plain = [{ id: "n", text: "hi", created: "2026-09-15T00:00:00.000Z" }] as ContentIdea[];
    expect(await migrateMarkdownAttachments(plain)).toBe(plain);
    expect(fs.writeTextFile).not.toHaveBeenCalled();
    expect(fs.remove).not.toHaveBeenCalled();
  });
});
