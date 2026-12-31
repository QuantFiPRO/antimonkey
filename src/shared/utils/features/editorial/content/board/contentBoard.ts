import type { ContentIdea, ContentIdeaSize } from "../../../../../support/model/types";
import { GRID_COLS, dropColumn, fineTrack, parseSpan, storedTrack } from "../text/contentSpans";

/** A 1-based track on the fine board; a note stores it back as `row` and `col` in whole or half tracks. */
export interface BoardPosition { row: number; col: number }
interface Placement extends BoardPosition { id: string; cols: number; rows: number }
const validTrack = (value: number | undefined) => value != null && Number.isFinite(value) && value >= 1;
const stored = (at: BoardPosition): BoardPosition => ({ row: storedTrack(at.row), col: storedTrack(at.col) });
const fineAt = (idea: ContentIdea): BoardPosition => ({ row: fineTrack(idea.row!), col: fineTrack(idea.col!) });

/** Snap the note's top edge, not the cursor, to a row of the square-track board. */
export function dropRow(top: number, boardTop: number, step: number): number {
  return step > 0 ? Math.max(1, Math.round((top - boardTop) / step) + 1) : 1;
}

/** Old notes retain sparse reading-order placement. Saved positions reserve real cells. */
export function contentBoardLayout(ideas: readonly ContentIdea[], priorityId?: string): Map<string, BoardPosition> {
  const placed: Placement[] = [];
  const positions = new Map<string, BoardPosition>();
  const overlaps = (a: Placement, b: Placement) => a.col < b.col + b.cols && a.col + a.cols > b.col
    && a.row < b.row + b.rows && a.row + a.rows > b.row;
  const reserve = (idea: ContentIdea, row: number, col: number) => {
    const span = parseSpan(idea.size);
    const candidate = { id: idea.id, row, col, ...span };
    let collisions = placed.filter((item) => overlaps(candidate, item));
    while (collisions.length) {
      candidate.row = Math.max(...collisions.map((item) => item.row + item.rows));
      collisions = placed.filter((item) => overlaps(candidate, item));
    }
    placed.push(candidate);
    positions.set(idea.id, { row: candidate.row, col });
  };
  let row = 1;
  let col = 1;
  const placeGroup = (group: ContentIdea[]) => {
    const anchored = group.filter((idea) => validTrack(idea.row));
    const priority = anchored.find((idea) => idea.id === priorityId);
    for (const idea of priority ? [priority, ...anchored.filter((item) => item !== priority)] : anchored) {
      const start = validTrack(idea.col) ? fineTrack(idea.col!) : 1;
      reserve(idea, fineTrack(idea.row!), dropColumn(start - 1, 0, 1, parseSpan(idea.size).cols));
    }
    for (const idea of group.filter((item) => !validTrack(item.row))) {
      const span = parseSpan(idea.size);
      if (validTrack(idea.col)) {
        const start = dropColumn(fineTrack(idea.col!) - 1, 0, 1, span.cols);
        if (start < col) row++;
        col = start;
        reserve(idea, row, col);
        row = positions.get(idea.id)!.row;
      } else {
        let candidate = { id: idea.id, row, col, ...span };
        while (col + span.cols - 1 > GRID_COLS || placed.some((item) => overlaps(candidate, item))) {
          col++;
          if (col + span.cols - 1 > GRID_COLS) { row++; col = 1; }
          candidate = { id: idea.id, row, col, ...span };
        }
        reserve(idea, row, col);
      }
      col += span.cols;
    }
  };
  // Pinning still leads the board; an unpinned drag cannot displace a pinned card.
  placeGroup(ideas.filter((idea) => idea.pinned));
  placeGroup(ideas.filter((idea) => !idea.pinned));
  return positions;
}

export function withBoardPositions(ideas: readonly ContentIdea[], priorityId?: string): ContentIdea[] {
  const layout = contentBoardLayout(ideas, priorityId);
  return ideas.map((idea) => {
    const position = stored(layout.get(idea.id)!);
    return idea.row === position.row && idea.col === position.col ? idea : { ...idea, ...position };
  });
}

/** Recompute from the gesture's original board so preview moves never accumulate. */
export function placeContentCard(
  origin: readonly ContentIdea[], id: string, position: BoardPosition, size?: ContentIdeaSize,
): ContentIdea[] {
  if (size === undefined) {
    const frozen = withBoardPositions(origin), at = frozen.find(idea => idea.id === id);
    return at ? moveContentCards(frozen, new Set([id]), { row: position.row - fineAt(at).row, col: position.col - fineAt(at).col }) : frozen;
  }
  const frozen = withBoardPositions(origin);
  const next = frozen.map((idea) => idea.id === id ? {
    ...idea, ...stored(position), ...(size === undefined ? {} : { size }),
  } : idea);
  return withBoardPositions(next, id);
}

/** Move a rigid selection; only intersecting neighbours cascade down, in board order. */
export function moveContentCards(origin: readonly ContentIdea[], ids: ReadonlySet<string>, delta: BoardPosition): ContentIdea[] {
  const frozen = withBoardPositions(origin);
  const held = frozen.filter(idea => ids.has(idea.id));
  if (!held.length) return frozen;
  const box = (idea: ContentIdea): Placement => ({ id: idea.id, ...fineAt(idea), ...parseSpan(idea.size) });
  const overlaps = (a: Placement, b: Placement) => a.col < b.col + b.cols && a.col + a.cols > b.col
    && a.row < b.row + b.rows && a.row + a.rows > b.row;
  const dc = Math.max(1 - Math.min(...held.map(idea => fineAt(idea).col)), Math.min(Math.round(delta.col),
    GRID_COLS + 1 - Math.max(...held.map(idea => fineAt(idea).col + parseSpan(idea.size).cols))));
  let dr = Math.max(1 - Math.min(...held.map(idea => fineAt(idea).row)), Math.round(delta.row));
  const pinned = frozen.filter(idea => idea.pinned && !ids.has(idea.id)).map(box);
  // A fixed pinned card blocks the whole selection, keeping its internal spacing.
  let blocked = true;
  while (blocked) {
    blocked = false;
    for (const idea of held) {
      const candidate = { ...box(idea), row: fineAt(idea).row + dr, col: fineAt(idea).col + dc };
      for (const obstacle of pinned) if (overlaps(candidate, obstacle)) {
        dr += obstacle.row + obstacle.rows - candidate.row; blocked = true; break;
      }
      if (blocked) break;
    }
  }
  const positions = new Map<string, BoardPosition>();
  const placed = [...pinned];
  for (const idea of held) {
    const candidate = { ...box(idea), row: fineAt(idea).row + dr, col: fineAt(idea).col + dc };
    placed.push(candidate); positions.set(idea.id, candidate);
  }
  const neighbours = frozen.filter(idea => !ids.has(idea.id) && !idea.pinned)
    .sort((a, b) => a.row! - b.row! || a.col! - b.col!);
  for (const idea of neighbours) {
    const candidate = box(idea);
    let collisions = placed.filter(item => overlaps(candidate, item));
    while (collisions.length) {
      candidate.row = Math.max(...collisions.map(item => item.row + item.rows));
      collisions = placed.filter(item => overlaps(candidate, item));
    }
    placed.push(candidate); positions.set(idea.id, candidate);
  }
  return frozen.map(idea => {
    const at = positions.get(idea.id) && stored(positions.get(idea.id)!);
    return !at || (idea.row === at.row && idea.col === at.col) ? idea : { ...idea, row: at.row, col: at.col };
  });
}

/** Restore layout only; edits, attachment references and newly created notes survive. */
export function restoreBoardPositions(current: readonly ContentIdea[], snapshot: readonly ContentIdea[]): ContentIdea[] {
  const saved = new Map(snapshot.map((idea, index) => [idea.id, { row: idea.row, col: idea.col, index }]));
  return current.map(idea => {
    const at = saved.get(idea.id);
    return at ? { ...idea, row: at.row, col: at.col } : idea;
  }).sort((a, b) => (saved.get(a.id)?.index ?? Infinity) - (saved.get(b.id)?.index ?? Infinity));
}

export function sameBoardPositions(left: readonly ContentIdea[], right: readonly ContentIdea[]): boolean {
  return left.length === right.length && left.every((idea, index) => idea.id === right[index].id
    && idea.row === right[index].row && idea.col === right[index].col);
}

/** Keep the stored list and keyboard/filter reading order in step with the arranged board. */
export function boardReadingOrder(ideas: readonly ContentIdea[]): ContentIdea[] {
  const layout = contentBoardLayout(ideas);
  return [...ideas].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    || layout.get(a.id)!.row - layout.get(b.id)!.row || layout.get(a.id)!.col - layout.get(b.id)!.col);
}
