import type { ContentIdeaSize, ContentIdeaSizeName, ContentIdeaSpan } from "../../../../../support/model/types";

/** The board is twenty-four tracks wide, twice as fine as the twelve it began with, so a note
 *  can be sized and placed to half of what used to be one step. Stored sizes and positions
 *  stay in the original track unit ("6x4", col 3) and may now end in .5 ("5.5x3.5"); every
 *  value in the code, a CardSpan or a board position, is in these finer tracks. Row tracks
 *  are square with column tracks (see --content-row), which is what makes a diagonal drag
 *  feel even. */
export const GRID_COLS = 24;
/** Fine tracks per stored track. */
export const TRACK_SCALE = 2;
export const MIN_SPAN = 3;
export const MAX_SPAN = 24;

export interface CardSpan {
  cols: number;
  rows: number;
}

export const DEFAULT_SPAN: CardSpan = { cols: 12, rows: 8 };

/** A stored 1-based track (3, or 3.5 for half a track in) as a 1-based fine track, and back. */
export const fineTrack = (stored: number) => Math.max(1, Math.round(stored * TRACK_SCALE - (TRACK_SCALE - 1)));
export const storedTrack = (fine: number) => (fine + TRACK_SCALE - 1) / TRACK_SCALE;

/** Legacy preset names map to the spans that reproduce their original pixel sizes:
 *  at the board's 1100px max width a 12-track column is 77px, so 6x4 is the 542x356
 *  that `standard` used to be. Old notes therefore render unchanged. */
const PRESETS: Record<ContentIdeaSizeName, CardSpan> = {
  compact: { cols: 8, rows: 8 },
  standard: { cols: 12, rows: 8 },
  wide: { cols: 24, rows: 8 },
  tall: { cols: 12, rows: 18 },
};

/** The named shapes: offered in the note menu, stepped through by a bare click on the
 *  handle, and used to label a dragged span that happens to land on one. Smallest first
 *  so the click cycle grows the card. */
export const SPAN_PRESETS: { span: CardSpan; label: string; hint: string }[] = [
  { span: { cols: 6, rows: 6 }, label: "Small", hint: "Square" },
  { span: { cols: 8, rows: 8 }, label: "Compact", hint: "Square" },
  { span: DEFAULT_SPAN, label: "Standard", hint: "Default" },
  { span: { cols: 12, rows: 18 }, label: "Tall", hint: "Portrait" },
  { span: { cols: 24, rows: 8 }, label: "Wide", hint: "Full row" },
];

export function clampSpan(cols: number, rows: number): CardSpan {
  const clamp = (n: number) => Math.min(MAX_SPAN, Math.max(MIN_SPAN, Math.round(n)));
  return { cols: clamp(cols), rows: clamp(rows) };
}

export function parseSpan(size: ContentIdeaSize | undefined): CardSpan {
  if (!size) return DEFAULT_SPAN;
  const preset = PRESETS[size as ContentIdeaSizeName];
  if (preset) return preset;
  const match = /^(\d+(?:\.5)?)x(\d+(?:\.5)?)$/.exec(size);
  if (!match) return DEFAULT_SPAN;
  return clampSpan(Number(match[1]) * TRACK_SCALE, Number(match[2]) * TRACK_SCALE);
}

export function formatSpan(span: CardSpan): ContentIdeaSpan {
  return `${span.cols / TRACK_SCALE}x${span.rows / TRACK_SCALE}`;
}

export function spansEqual(a: CardSpan, b: CardSpan): boolean {
  return a.cols === b.cols && a.rows === b.rows;
}

export function presetLabelFor(span: CardSpan): string | null {
  return SPAN_PRESETS.find((preset) => spansEqual(preset.span, span))?.label ?? null;
}

/** Pointer travel to span, rounded so a half-track of movement already shows a step —
 *  the card reflows under the pointer instead of waiting for release. */
export function spanFromDrag(start: CardSpan, dx: number, dy: number, step: number): CardSpan {
  if (step <= 0) return clampSpan(start.cols, start.rows);
  return clampSpan(start.cols + dx / step, start.rows + dy / step);
}

export function cycleSpan(span: CardSpan): CardSpan {
  const index = SPAN_PRESETS.findIndex((preset) => spansEqual(preset.span, span));
  return SPAN_PRESETS[(index + 1) % SPAN_PRESETS.length].span;
}

/** The 1-based track a dragged note's left edge lands nearest, kept far enough left
 *  that its whole span still fits on the board. `step` is one track plus one gap. */
export function dropColumn(noteLeft: number, gridLeft: number, step: number, cols: number): number {
  const lastStart = GRID_COLS - Math.min(Math.max(cols, 1), GRID_COLS) + 1;
  if (!(step > 0)) return 1;
  const col = Math.round((noteLeft - gridLeft) / step) + 1;
  return Math.min(lastStart, Math.max(1, col));
}

/** The CSS `grid-column` for a note. One that was never dropped anywhere is placed by
 *  its span alone; one that was is started on the track it was dropped on, so the grid's
 *  auto-placement cannot slide it back to the left. A note widened since its drop is
 *  pulled left just enough to keep its span on the board. */
export function gridColumnFor(span: CardSpan, col?: number): string {
  if (col === undefined || !Number.isFinite(col) || col < 1) return `span ${span.cols}`;
  const start = Math.max(1, Math.min(Math.round(col), GRID_COLS - span.cols + 1));
  return `${start} / span ${span.cols}`;
}
