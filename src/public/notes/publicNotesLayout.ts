import type { ContentIdea } from "../../shared/support/model/types";
import { parseSpan, type CardSpan } from "../../shared/utils/features/editorial/content/text/contentSpans";

export interface PublicNotePlacement extends CardSpan { row: number; col: number }

/** Compact the published subset without leaving holes for private desktop notes.
 * Keep the owner's reading order and varied shapes, bounded for a public board.
 */
export function publicNotesLayout(notes: readonly ContentIdea[]): Map<string, PublicNotePlacement> {
  const occupied = new Set<string>();
  const placements = new Map<string, PublicNotePlacement>();
  for (const note of notes) {
    const saved = parseSpan(note.size);
    // the saved span is in the desktop board's finer tracks, twice the public board's
    const cols = saved.cols <= 8 ? 4 : saved.cols <= 16 ? 6 : 12;
    const rows = Math.max(3, Math.min(6, Math.round(saved.rows * cols / saved.cols)));
    let row = 1, col = 1;
    const cells = (r: number, c: number) => Array.from({ length: rows }, (_, y) =>
      Array.from({ length: cols }, (_, x) => `${r + y}:${c + x}`)).flat();
    while (cells(row, col).some(cell => occupied.has(cell))) {
      col++;
      if (col + cols > 13) { row++; col = 1; }
    }
    cells(row, col).forEach(cell => occupied.add(cell));
    placements.set(note.id, { row, col, rows, cols });
  }
  return placements;
}
