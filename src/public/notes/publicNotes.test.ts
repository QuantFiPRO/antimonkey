import { describe, expect, it } from "vitest";
import { publicNotes } from "./publicNotes";

describe("public Notes projection", () => {
  it("keeps note content and approved files without storage or operator fields", () => {
    const id = "123456789abcde0", file = `/api/notes/files/${id}/photo.png`;
    const [note] = publicNotes([{ id, text: "Note", description: "**Body**", created: "2026-10-02", images: [file, "/api/notes/files/foreign12345678/private.png", "https://private.invalid/image.png"], metadata: { sourceId: "local" }, isPublic: true }]);
    expect(note.text).toBe("Note");
    expect(note.images).toEqual([file]);
    expect(note).not.toHaveProperty("metadata");
    expect(note).not.toHaveProperty("isPublic");
  });
  it("rejects malformed records, layouts and foreign attachments", () => {
    expect(publicNotes({ items: [] })).toEqual([]);
    const notes = publicNotes([null, { id: "../bad" }, { id: "123456789abcde0", text: {}, row: -1, col: 14, size: "bad", attachment: { kind: "csv", file: "https://private.invalid/data.csv" } }]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ text: "", size: "standard", row: undefined, col: undefined });
    expect(notes[0].attachment).toBeUndefined();
  });
});
