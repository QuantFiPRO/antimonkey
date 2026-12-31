import { describe, expect, it } from "vitest";
import type { ContentIdea } from "../../../model/types";
import { editNoteSearch, noteSearchValue, notesMatching, publicNotes } from "./notesQuery";

const note = (patch: Partial<ContentIdea>): ContentIdea => ({
  id: patch.id ?? "n",
  text: patch.text ?? "",
  created: "2026-09-15T00:00:00.000Z",
  ...patch,
});

describe("public notes", () => {
  it("keeps combined text/tag filters visible and clears both through the input", () => {
    expect(noteSearchValue("earnings", "uamy")).toBe("#uamy earnings");
    expect(editNoteSearch("#uamy updated", "uamy")).toEqual({ tag: "uamy", query: "updated" });
    expect(editNoteSearch("#uamy", "uamy")).toEqual({ tag: "uamy", query: "" });
    expect(editNoteSearch("", "uamy")).toEqual({ tag: "", query: "" });
    expect(editNoteSearch("other", "uamy")).toEqual({ tag: "", query: "other" });
  });
  it("keeps only notes explicitly marked public", () => {
    const ideas = [
      note({ id: "a", text: "private" }),
      note({ id: "b", text: "shared", isPublic: true }),
      note({ id: "c", text: "off", isPublic: false }),
    ];
    expect(publicNotes(ideas).map((idea) => idea.id)).toEqual(["b"]);
  });

  it("searches the public list without changing which notes are public", () => {
    const ideas = publicNotes([
      note({ id: "a", text: "Copper", isPublic: true }),
      note({ id: "b", text: "Gold", description: "hidden", isPublic: true }),
    ]);
    expect(notesMatching(ideas, "gold").map((idea) => idea.id)).toEqual(["b"]);
  });
});
