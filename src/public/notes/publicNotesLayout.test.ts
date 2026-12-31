import { describe, expect, it } from "vitest";
import { publicNotesLayout } from "./publicNotesLayout";
import type { ContentIdea } from "../../shared/support/model/types";

describe("public notes bento layout", () => {
  it("compacts sparse desktop positions without mutating the saved layout", () => {
    const notes: ContentIdea[] = [
      { id: "a", text: "A", created: "", col: 7, row: 100, size: "4x4" },
      { id: "b", text: "B", created: "", col: 1, row: 500, size: "6x9" },
      { id: "c", text: "C", created: "", col: 1, row: 900, size: "wide" },
    ];
    const before = JSON.stringify(notes);
    const layout = publicNotesLayout(notes);
    expect(layout.get("a")).toMatchObject({ row: 1, col: 1, cols: 4 });
    expect(layout.get("b")).toMatchObject({ row: 1, col: 5, cols: 6, rows: 6 });
    expect(layout.get("c")!.row).toBeLessThan(10);
    expect(JSON.stringify(notes)).toBe(before);
    const occupied = new Set<string>();
    for (const card of layout.values()) {
      expect(card.col + card.cols).toBeLessThanOrEqual(13);
      for (let row = card.row; row < card.row + card.rows; row++) for (let col = card.col; col < card.col + card.cols; col++) {
        const key = `${row}:${col}`;
        expect(occupied.has(key)).toBe(false); occupied.add(key);
      }
    }
  });
});
