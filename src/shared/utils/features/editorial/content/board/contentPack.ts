import type { ContentIdea } from "../../../../../support/model/types";
import { GRID_COLS, parseSpan, storedTrack } from "../text/contentSpans";
import { boardReadingOrder, type BoardPosition } from "./contentBoard";

/** Notes placed across all trial packings. It is spent by work, not by trial, so a board of
 *  300 notes arranges as fast as one of 30, and the result never depends on the machine. */
const WORK_BUDGET = 9000;
/** How far a note may travel from its reading-order slot while the packer looks for a tighter fit. */
const REACH = 10;
const PASSES = 6;
const FULL = (1 << GRID_COLS) - 1;

interface Piece { id: string; cols: number; rows: number }
interface Score { holes: number; height: number; drift: number }

/** First free spot in reading order (top row, then left), filling any hole a note fits in.
 *  `occupied[row]` is a bitmask of the taken tracks in that row. */
function place(occupied: number[], { cols, rows }: Piece): BoardPosition {
  let row = 0;
  while (occupied[row] === FULL) row++;
  for (; ; row++) {
    for (let start = 0; start <= GRID_COLS - cols; start++) {
      const mask = ((1 << cols) - 1) << start;
      let fits = true;
      for (let step = 0; step < rows && fits; step++) fits = ((occupied[row + step] ?? 0) & mask) === 0;
      if (!fits) continue;
      while (occupied.length < row + rows) occupied.push(0);
      for (let step = 0; step < rows; step++) occupied[row + step] |= mask;
      return { row: row + 1, col: start + 1 };
    }
  }
}

/** Empty tracks buried above a column's lowest note: gaps, as opposed to a ragged bottom edge.
 *  Each column holds `lowest row` tracks of which the notes fill their share of `area`. */
function buriedHoles(occupied: readonly number[], area: number): number {
  let remaining = FULL, tracks = 0;
  for (let row = occupied.length - 1; row >= 0 && remaining; row--) {
    for (let found = occupied[row] & remaining; found; found &= found - 1) tracks += row + 1;
    remaining &= ~occupied[row];
  }
  return tracks - area;
}

const better = (a: Score, b: Score) => a.holes !== b.holes ? a.holes < b.holes
  : a.height !== b.height ? a.height < b.height : a.drift < b.drift;

/** Re-place every note, at its own size, into the tightest gap-free board that still reads
 *  like the old one: pinned notes lead, the rest keep reading order wherever that already
 *  packs cleanly, and move only as far as it takes to close a gap or shorten the board. */
export function packContentBoard(ideas: readonly ContentIdea[]): ContentIdea[] {
  const ordered = boardReadingOrder(ideas);
  const piece = (idea: ContentIdea): Piece => ({ id: idea.id, ...parseSpan(idea.size) });
  const base: number[] = [], at = new Map<string, BoardPosition>();
  for (const idea of ordered.filter(item => item.pinned)) at.set(idea.id, place(base, piece(idea)));
  const rest = ordered.filter(item => !item.pinned).map(piece);
  const home = new Map(rest.map((item, index) => [item.id, index]));
  const area = ordered.reduce((sum, idea) => sum + parseSpan(idea.size).cols * parseSpan(idea.size).rows, 0);

  let work = 0;
  const score = (occupied: number[], order: readonly Piece[]): Score => ({
    holes: buriedHoles(occupied, area), height: occupied.length,
    drift: order.reduce((sum, item, index) => sum + Math.abs(index - home.get(item.id)!), 0),
  });
  // snaps[k] is the board after the pinned notes and the first k of `order`; a trial that
  // only moves a later note starts from there instead of from scratch
  const snaps: number[][] = [];
  const settle = (order: readonly Piece[]): Score => {
    const occupied = base.slice();
    snaps.length = 0; snaps.push(occupied.slice());
    for (const item of order) { place(occupied, item); snaps.push(occupied.slice()); }
    work += order.length;
    return score(occupied, order);
  };
  const trial = (order: readonly Piece[], from: number): Score => {
    const occupied = snaps[from].slice();
    for (let index = from; index < order.length; index++) place(occupied, order[index]);
    work += order.length - from;
    return score(occupied, order);
  };

  let order = rest, best = settle(order);
  for (let pass = 0; pass < PASSES && work < WORK_BUDGET; pass++) {
    let improved = false;
    for (let from = 0; from < order.length; from++) {
      for (let to = Math.max(0, from - REACH); to <= Math.min(order.length - 1, from + REACH); to++) {
        if (to === from || work >= WORK_BUDGET) continue;
        const candidate = order.slice();
        candidate.splice(to, 0, candidate.splice(from, 1)[0]);
        const next = trial(candidate, Math.min(from, to));
        if (!better(next, best)) continue;
        order = candidate; best = settle(order); improved = true;
        break;
      }
    }
    if (!improved) break;
  }
  const occupied = base.slice();
  for (const item of order) at.set(item.id, place(occupied, item));
  return ideas.map(idea => {
    const { row, col } = at.get(idea.id)!;
    return { ...idea, row: storedTrack(row), col: storedTrack(col) };
  });
}
