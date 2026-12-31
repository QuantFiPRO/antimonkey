import { describe, expect, it } from "vitest";
import type { ContentIdea } from "../../../../../support/model/types";
import { GRID_COLS, fineTrack, parseSpan, storedTrack } from "../text/contentSpans";
import { contentBoardLayout } from "./contentBoard";
import { packContentBoard } from "./contentPack";

const card = (id: string, size: ContentIdea["size"], extra: Partial<ContentIdea> = {}): ContentIdea => ({
  id, text: id, size, created: "2026-10-02T00:00:00Z", ...extra,
});
const rects = (ideas: ContentIdea[]) => ideas.map(idea => {
  const span = parseSpan(idea.size);
  const top = fineTrack(idea.row!), left = fineTrack(idea.col!);
  return { id: idea.id, top, left, bottom: top + span.rows, right: left + span.cols };
});
const overlap = (a: ReturnType<typeof rects>[number], b: typeof a) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const height = (ideas: ContentIdea[]) => Math.max(...rects(ideas).map(r => r.bottom)) - 1;

const scattered = () => [
  card("a", "6x4", { row: 1, col: 1 }), card("b", "4x4", { row: 9, col: 8 }), card("c", "3x3", { row: 20, col: 2 }),
  card("d", "12x4", { row: 30, col: 1 }), card("e", "6x9", { row: 40, col: 7 }), card("f", "4x4", { row: 52, col: 1 }),
  card("g", "6x4", { row: 60, col: 1 }), card("h", "3x3", { row: 70, col: 5 }),
];

describe("packContentBoard", () => {
  it("never resizes, overlaps or overflows a note", () => {
    const before = scattered(), packed = packContentBoard(before);
    expect(packed.map(idea => [idea.id, idea.size])).toEqual(before.map(idea => [idea.id, idea.size]));
    const placed = rects(packed);
    for (const r of placed) { expect(r.left).toBeGreaterThanOrEqual(1); expect(r.right).toBeLessThanOrEqual(GRID_COLS + 1); }
    placed.forEach((a, i) => placed.slice(i + 1).forEach(b => expect(overlap(a, b)).toBe(false)));
  });

  it("closes the gaps a scattered board leaves", () => {
    const before = scattered();
    expect(height(packContentBoard(before))).toBeLessThan(height(withLayout(before)));
  });

  it("keeps an already tight reading-order board exactly as it is", () => {
    const tight = [card("a", "6x4", { row: 1, col: 1 }), card("b", "6x4", { row: 1, col: 7 }), card("c", "12x4", { row: 5, col: 1 })];
    expect(packContentBoard(tight).map(idea => [idea.row, idea.col])).toEqual([[1, 1], [1, 7], [5, 1]]);
  });

  it("lifts later notes into the hole beside a tall one", () => {
    const packed = packContentBoard([
      card("tall", "6x8", { row: 1, col: 1 }), card("wide", "12x4", { row: 9, col: 1 }),
      card("a", "6x4", { row: 13, col: 1 }), card("b", "6x4", { row: 13, col: 7 }),
    ]);
    expect(packed.map(idea => [idea.id, idea.row, idea.col])).toEqual([
      ["tall", 1, 1], ["wide", 9, 1], ["a", 1, 7], ["b", 5, 7],
    ]);
  });

  it("leads with pinned notes and is repeatable", () => {
    const board = [...scattered(), card("pin", "6x4", { pinned: true, row: 80, col: 1 })];
    const first = packContentBoard(board);
    expect(first.find(idea => idea.id === "pin")).toMatchObject({ row: 1, col: 1 });
    expect(packContentBoard(board)).toEqual(first);
    // the arranged board survives the app's own layout pass untouched
    const a = first.find(i => i.id === "a")!;
    expect(contentBoardLayout(first).get("a")).toEqual({ row: fineTrack(a.row!), col: fineTrack(a.col!) });
  });
});

function withLayout(ideas: ContentIdea[]): ContentIdea[] {
  const layout = contentBoardLayout(ideas);
  return ideas.map(idea => ({ ...idea, row: storedTrack(layout.get(idea.id)!.row), col: storedTrack(layout.get(idea.id)!.col) }));
}
