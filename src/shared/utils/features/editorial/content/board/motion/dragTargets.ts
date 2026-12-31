/** Board placement uses note rectangles. Deletion requires explicit pointer
 * entry into the separate sidebar target, independent of the note's size. */

/** The parts of a DOMRect these functions use, so callers can pass a real one. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

const BOARD_PAD_X = 160;
const BOARD_PAD_TOP = 8;
const BOARD_PAD_BOTTOM = 160;

/** Deletion requires pointer entry into the visible sidebar target. Card size
 * and overlap never arm it while the pointer remains on the Notes canvas. */
export function trashArmed(pointer: Point, _note: Box, trash: Box): boolean {
  return pointer.x >= trash.left && pointer.x <= trash.right
    && pointer.y >= trash.top && pointer.y <= trash.bottom;
}

/** The board plus the margin beside a centred grid and the run-off under the last row.
 *  Kept tight at the top so the toolbar never reads as drop space. */
export function withinBoardBand(pointer: Point, board: Box): boolean {
  return (
    pointer.x >= board.left - BOARD_PAD_X &&
    pointer.x <= board.right + BOARD_PAD_X &&
    pointer.y >= board.top - BOARD_PAD_TOP &&
    pointer.y <= board.bottom + BOARD_PAD_BOTTOM
  );
}

/** Closest card by edge distance; zero when the point is inside one. */
export function nearestRect<T>(pointer: Point, items: { id: T; rect: Box }[]): T | null {
  let best = Infinity;
  let found: T | null = null;
  for (const { id, rect } of items) {
    const dx = Math.max(rect.left - pointer.x, 0, pointer.x - rect.right);
    const dy = Math.max(rect.top - pointer.y, 0, pointer.y - rect.bottom);
    const distance = dx * dx + dy * dy;
    if (distance < best) {
      best = distance;
      found = id;
    }
  }
  return found;
}

/** Whether a point sits past a card in reading order — below it, or level and right of
 *  its middle. Decides which side of the nearest card a hole belongs to. */
export function insertsAfter(pointer: Point, rect: Box): boolean {
  if (pointer.y > rect.bottom) return true;
  if (pointer.y < rect.top) return false;
  return pointer.x > rect.left + rect.width / 2;
}

/** Move `fromId` to `toId`'s position, or just past it when `after` is set. Returns the
 *  original list unchanged when the move is impossible or would be a no-op, so callers
 *  can use identity to skip a re-render. */
export function moveInto<T extends { id: string }>(
  list: T[],
  fromId: string,
  toId: string,
  after: boolean,
): T[] {
  const from = list.findIndex((item) => item.id === fromId);
  const to = list.findIndex((item) => item.id === toId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  // resolved after the removal for the `after` case, so the index never shifts by one
  next.splice(after ? next.findIndex((item) => item.id === toId) + 1 : to, 0, moved);
  return next;
}
