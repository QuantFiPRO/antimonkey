import type { ContentIdea } from "../../../model/types";
import { withBoardPositions } from "../../../../utils/features/editorial/content/board/contentBoard";

/** Only positions are local. Stored text, files, sizes and publication flags are never trusted. */
export function restoreNoteLayout(notes: ContentIdea[], stored: string | null): ContentIdea[] {
  if (!stored) return notes;
  try {
    const raw: unknown = JSON.parse(stored);
    if (!Array.isArray(raw)) return notes;
    const positions = new Map<string, { row: number; col: number }>();
    for (const item of raw) {
      if (item && typeof item.id === "string"
        && Number.isInteger(item.row * 2) && item.row >= 1 && item.row <= 10000
        && Number.isInteger(item.col * 2) && item.col >= 1 && item.col <= 12.5) {
        positions.set(item.id, { row: item.row, col: item.col });
      }
    }
    return withBoardPositions(notes.map(note => ({ ...note, ...positions.get(note.id) })));
  } catch { return notes; }
}

export function noteLayoutSnapshot(notes: ContentIdea[]): string {
  return JSON.stringify(notes.map(({ id, row, col }) => ({ id, row, col })));
}
