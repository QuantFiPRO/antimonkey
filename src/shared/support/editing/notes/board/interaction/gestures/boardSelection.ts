import type { ContentIdea } from "../../../../../model/types";
import { contentBoardLayout } from "../../../../../../utils/features/editorial/content/board/contentBoard";
import { parseSpan } from "../../../../../../utils/features/editorial/content/text/contentSpans";

export interface SelectionBox { left: number; top: number; width: number; height: number }
export function selectionBox(start: { x: number; y: number }, end: { x: number; y: number }): SelectionBox {
  return { left: Math.min(start.x, end.x), top: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) };
}

/** Measure once per gesture, in board coordinates so scrolling cannot move the anchors. */
export function boardSelectionBounds(ideas: readonly ContentIdea[], step: number, gap: number): Map<string, SelectionBox> {
  const positions = contentBoardLayout(ideas);
  return new Map(ideas.map(idea => {
    const at = positions.get(idea.id)!, span = parseSpan(idea.size);
    return [idea.id, { left: (at.col - 1) * step, top: (at.row - 1) * step, width: span.cols * step - gap, height: span.rows * step - gap }];
  }));
}

export function notesInSelection(bounds: ReadonlyMap<string, SelectionBox>, box: SelectionBox): Set<string> {
  if (box.width === 0 || box.height === 0) return new Set();
  return new Set([...bounds].filter(([, at]) => at.left < box.left + box.width && at.left + at.width > box.left
    && at.top < box.top + box.height && at.top + at.height > box.top).map(([id]) => id));
}
