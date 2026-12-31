import { describe, expect, it } from "vitest";
import { noteLayoutSnapshot, restoreNoteLayout } from "./localNoteLayout";
import type { ContentIdea } from "../../../model/types";

const notes: ContentIdea[] = [{ id: "a", text: "Published", description: "Real body", created: "2026-10-02", size: "3x4" }];
describe("public Notes local arrangement", () => {
  it("restores only positions, never local copies of text, sizes or publication", () => {
    const restored = restoreNoteLayout(notes, JSON.stringify([{ id: "a", row: 8, col: 4, text: "Fake", size: "12x20", isPublic: false }]));
    expect(restored[0]).toEqual({ ...notes[0], row: 8, col: 4 });
    expect(JSON.parse(noteLayoutSnapshot(restored))).toEqual([{ id: "a", row: 8, col: 4 }]);
  });
  it("ignores malformed storage and removed note identities", () => {
    expect(restoreNoteLayout(notes, "broken")).toBe(notes);
    expect(restoreNoteLayout(notes, JSON.stringify([{ id: "a", row: -1, col: 1 }, { id: "removed", row: 1, col: 1 }]))[0].text).toBe("Published");
  });
});
