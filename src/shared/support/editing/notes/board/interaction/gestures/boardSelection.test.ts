import { describe, expect, it } from "vitest";
import { boardSelectionBounds, notesInSelection, selectionBox } from "./boardSelection";
import type { ContentIdea } from "../../../../../model/types";

const notes: ContentIdea[] = [
  { id: "left", text: "Left", created: "", row: 1, col: 1, size: "6x4" },
  { id: "right", text: "Right", created: "", row: 5, col: 7, size: "6x4" },
];
describe("note box selection", () => {
  it("selects intersected notes in either drag direction and leaves gaps clear", () => {
    const bounds = boardSelectionBounds(notes, 50, 16);
    const a = { x: 0, y: 0 }, b = { x: 1200, y: 800 };
    expect(selectionBox(a, b)).toEqual(selectionBox(b, a));
    expect([...notesInSelection(bounds, selectionBox(b, a))]).toEqual(["left", "right"]);
    expect([...notesInSelection(bounds, { left: 600, top: 0, width: 600, height: 400 })]).toEqual([]);
    expect([...notesInSelection(bounds, { left: 1180, top: 780, width: 10, height: 10 })]).toEqual(["right"]);
  });
  it("does not turn a click or a grid gap into a selection", () => {
    const bounds = boardSelectionBounds(notes, 50, 16);
    expect(notesInSelection(bounds, { left: 0, top: 0, width: 0, height: 0 }).size).toBe(0);
    expect(notesInSelection(bounds, { left: 584, top: 0, width: 16, height: 384 }).size).toBe(0);
  });
});
