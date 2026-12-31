import { describe, expect, it } from "vitest";
import type { ContentIdea } from "../../../../../support/model/types";
import * as board from "./contentBoard";
import { boardReadingOrder, dropRow, restoreBoardPositions, withBoardPositions } from "./contentBoard";
import { fineTrack, storedTrack } from "../text/contentSpans";

// The board works in twice-as-fine tracks, but a note stores its row, col and size in the
// original track unit. These tests were written in that original unit and are kept in it:
// passing them through here is what proves old boards still lay out exactly as before.
const toFine = (at: { row: number; col: number }) => ({ row: fineTrack(at.row), col: fineTrack(at.col) });
const placeContentCard: typeof board.placeContentCard = (origin, id, position, size) => board.placeContentCard(origin, id, toFine(position), size);
const moveContentCards: typeof board.moveContentCards = (origin, ids, delta) => board.moveContentCards(origin, ids, { row: delta.row * 2, col: delta.col * 2 });
const contentBoardLayout: typeof board.contentBoardLayout = (ideas, priority) => new Map([...board.contentBoardLayout(ideas, priority)]
  .map(([id, at]) => [id, { row: storedTrack(at.row), col: storedTrack(at.col) }]));

const card = (id: string, size: ContentIdea["size"], row?: number, col?: number): ContentIdea => ({
  id, text: id, size, row, col, created: "2026-10-02T00:00:00Z",
});
const screenshotBoard = () => [
  card("table", "6x5", 1, 1), card("stats", "3x2", 1, 7), card("antimony", "4x3", 3, 7),
  card("diffusion", "4x4", 6, 5), card("montana", "3x4", 6, 9), card("heisenburg", "4x4", 8, 1),
  card("bolivia", "3x4", 12, 4), card("qa", "4x5", 12, 7),
];

describe("Content board placement", () => {
  it("moves Heisenburg level with Diffusion without changing any other note", () => {
    const original = screenshotBoard();
    const next = placeContentCard(original, "heisenburg", { row: 6, col: 1 });
    expect(next.find((idea) => idea.id === "heisenburg")?.row).toBe(6);
    for (const idea of original.filter((item) => item.id !== "heisenburg")) {
      expect(next.find((item) => item.id === idea.id)).toBe(idea);
    }
    expect(original.find((idea) => idea.id === "heisenburg")?.row).toBe(8);
  });

  it("restores the same placement after saving and reloading the note JSON", () => {
    const next = placeContentCard(screenshotBoard(), "heisenburg", { row: 6, col: 1 });
    const loaded: ContentIdea[] = JSON.parse(JSON.stringify(next));
    expect(contentBoardLayout(loaded)).toEqual(contentBoardLayout(next));
    expect(contentBoardLayout(loaded).get("heisenburg")).toEqual({ row: 6, col: 1 });
  });

  it("does not accumulate collision shifts when the pointer leaves an occupied slot", () => {
    const original = screenshotBoard();
    const overlap = placeContentCard(original, "heisenburg", { row: 6, col: 5 });
    expect(overlap.find((idea) => idea.id === "diffusion")?.row).toBe(10);
    const gap = placeContentCard(original, "heisenburg", { row: 6, col: 1 });
    expect(gap.find((idea) => idea.id === "diffusion")?.row).toBe(6);
  });

  it("shifts actual collisions and leaves separate columns alone", () => {
    const original = screenshotBoard();
    const next = placeContentCard(original, "heisenburg", { row: 6, col: 5 });
    expect(next.find((idea) => idea.id === "diffusion")?.row).toBe(10);
    expect(next.find((idea) => idea.id === "qa")?.row).toBe(14);
    expect(next.find((idea) => idea.id === "bolivia")?.row).toBe(14);
    for (const id of ["table", "stats", "antimony", "montana"]) {
      expect(next.find((idea) => idea.id === id)).toEqual(original.find((idea) => idea.id === id));
    }
  });

  it("keeps a pinned note in place when an unpinned note is held over it", () => {
    const pinned = { ...card("pinned", "6x4", 1, 1), pinned: true };
    const next = placeContentCard([pinned, card("held", "6x4", 5, 1)], "held", { row: 1, col: 1 });
    expect(next[0]).toBe(pinned);
    expect(next[1].row).toBe(5);
  });

  it("retains sparse placement for legacy notes with spans and column hints", () => {
    const layout = contentBoardLayout([card("tall", "6x9"), card("short", "6x4"), card("left", "4x4", undefined, 1), card("right", "4x4", undefined, 7)]);
    expect([...layout.values()]).toEqual([{ row: 1, col: 1 }, { row: 1, col: 7 }, { row: 10, col: 1 }, { row: 10, col: 7 }]);
  });

  it("clamps a saved column when a card grows beyond the right edge", () => {
    const next = placeContentCard([card("wide", "4x4", 1, 9), card("below", "6x4", 5, 1)], "wide", { row: 1, col: 9 }, "9x4");
    expect(next[0].col).toBe(4);
    expect(next[1].row).toBe(5);
  });

  it("reserves saved cells before placing a legacy note into a free slot", () => {
    const next = withBoardPositions([card("legacy", "6x4"), card("saved", "6x4", 1, 1)]);
    expect(next.map(({ row, col }) => ({ row, col }))).toEqual([{ row: 1, col: 7 }, { row: 1, col: 1 }]);
  });

  it("orders an arranged board by rows and columns while retaining pinned priority", () => {
    const notes = [card("bottom", "4x4", 10, 1), card("right", "4x4", 5, 5), card("left", "4x4", 5, 1)];
    expect(boardReadingOrder(notes).map((idea) => idea.id)).toEqual(["left", "right", "bottom"]);
  });

  it("snaps the card top correctly through scroll and clamps above the board", () => {
    expect(dropRow(363, 30, 66.6)).toBe(6);
    expect(dropRow(63, -270, 66.6)).toBe(6);
    expect(dropRow(-200, 30, 66.6)).toBe(1);
    expect(dropRow(100, 30, 0)).toBe(1);
  });

  it("pushes neighbours in physical order even when the saved list is out of order", () => {
    const notes = [card("lower", "6x4", 9, 1), card("upper", "6x4", 5, 1), card("held", "6x4", 1, 7)];
    const next = placeContentCard(notes, "held", { row: 5, col: 1 });
    expect(next.find(idea => idea.id === "upper")?.row).toBe(9);
    expect(next.find(idea => idea.id === "lower")?.row).toBe(13);
  });

  it("moves fifty selected notes into a gap without changing their spacing or unselected columns", () => {
    const notes = [card("untouched", "4x4", 1, 9), ...Array.from({ length: 50 }, (_, index) => card(`note-${index}`, "4x4", 10 + index * 4, 1))];
    const selected = new Set(notes.slice(1).map(idea => idea.id));
    const next = moveContentCards(notes, selected, { row: -9, col: 0 });
    expect(next[0]).toBe(notes[0]);
    next.slice(1).forEach((idea, index) => expect([idea.row, idea.col]).toEqual([1 + index * 4, 1]));
    expect(notes[1].row).toBe(10);
  });

  it("clamps the selection as one unit at the left, right and top boundaries", () => {
    const notes = [card("a", "4x4", 5, 3), card("b", "4x4", 9, 7)];
    const selected = new Set(["a", "b"]);
    expect(moveContentCards(notes, selected, { row: -100, col: -100 }).map(({ row, col }) => [row, col])).toEqual([[1, 1], [5, 5]]);
    expect(moveContentCards(notes, selected, { row: 0, col: 100 }).map(({ row, col }) => [row, col])).toEqual([[5, 5], [9, 9]]);
  });

  it("keeps empty space after moving a note away and restores a complete layout on undo", () => {
    const original = [card("left", "6x4", 1, 1), card("right", "6x4", 1, 7), card("below", "6x4", 5, 1)];
    const down = placeContentCard(original, "right", { row: 5, col: 1 });
    const returned = placeContentCard(down, "right", { row: 1, col: 7 });
    expect(returned.find(idea => idea.id === "below")?.row).toBe(9);
    const edited = returned.map(idea => ({ ...idea, text: `Edited ${idea.text}`, description: "new body", images: ["retained.png"] }));
    const restored = restoreBoardPositions([...edited, card("new", "4x4", 20, 1)], original);
    expect(restored.slice(0, 3).map(({ row, col }) => [row, col])).toEqual([[1, 1], [1, 7], [5, 1]]);
    expect(restored[0]).toMatchObject({ text: "Edited left", description: "new body", images: ["retained.png"] });
    expect(restored[3].id).toBe("new");
  });

  it("places a note on a half track and keeps every other note where it was", () => {
    const original = [card("a", "6x4", 1, 1), card("b", "6x4", 10, 7)];
    const next = board.placeContentCard(original, "a", { row: 2, col: 6 }, "5.5x3.5");
    expect(next[0]).toMatchObject({ size: "5.5x3.5", row: 1.5, col: 3.5 });
    expect(board.contentBoardLayout(next).get("a")).toEqual({ row: 2, col: 6 });
    expect(next[1].row).toBe(10);
    const reloaded: ContentIdea[] = JSON.parse(JSON.stringify(next));
    expect(board.contentBoardLayout(reloaded)).toEqual(board.contentBoardLayout(next));
  });
});
