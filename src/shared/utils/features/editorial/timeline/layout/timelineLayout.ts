import { assertTimelineWhen,type TimelineWhen } from "../../../../../data/editorial/timeline/timelineEvents";
import { normalizeTimelineTime,daysBetween } from "../timelineDates";
import { yearMarks } from "../timelineMarks";

export interface TemporalEvent {
  when: TimelineWhen;
}

export interface NormalizedTimelineTime {
  start: string;
  end: string;
  anchor: string;
  display: string;
  year: number;
}

export type EventState = "past" | "today" | "upcoming";

export interface PlacedEvent<E extends TemporalEvent> {
  event: E;
  /** Chronological position. */
  index: number;
  row: number;
  /** Position along the row in reading order (0 = where the track enters the row). */
  step: number;
  /** Screen slot, 0 = leftmost. */
  column: number;
  /**
   * Height of the card above the track, 0–2, cycling by screen slot so side-by-
   * side cards never sit at the same height (the dp.gg page's h1/h2/h3).
   */
  level: 0 | 1 | 2;
  state: EventState;
  /** The first event whose interval has not ended before today. */
  next: boolean;
}

export interface TimelineRow {
  index: number;
  /** Odd rows read right to left. */
  reversed: boolean;
  count: number;
}

export interface TimelineMark {
  row: number;
  column: number;
}

export interface YearMark extends TimelineMark {
  year: number;
}

export interface TimelineLayout<E extends TemporalEvent> {
  perRow: number;
  rows: TimelineRow[];
  events: PlacedEvent<E>[];
  /** Where today falls on the track. */
  today: TimelineMark;
  /** Where the calendar year turns over between two events, labelled with the new year. */
  years: YearMark[];
}

/** Local calendar day as YYYY-MM-DD. */
export function localDayKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Slots per row for a board `width` px wide: as many as fit at `minSpacing`
 * apart (up to `maxPerRow`, the dp.gg page's twelve), then evened out so no
 * row runs disproportionately short — 36 events make 3 × 12, or 4 × 9 when
 * twelve do not fit.
 * A board too narrow for even two slots gets one centred column.
 */
export function columnsForWidth(
  width: number,
  count: number,
  { padding = 64, minSpacing = 60, minPerRow = 4, maxPerRow = 12 } = {},
): number {
  if (count <= 1 || width - 2 * padding < minSpacing) return 1;
  let perRow = Math.min(maxPerRow, count);
  while (perRow > minPerRow && (width - 2 * padding) / (perRow - 1) < minSpacing) perRow--;
  const rows = Math.ceil(count / perRow);
  return Math.ceil(count / rows);
}

export type TimelineLoadState = "loading" | "ready" | "failed";

export interface TimelineFrame {
  /** The shared page loader, while the transcript history is still on its way. */
  loader: boolean;
  /** Rows, cards and the brand may be drawn. */
  rows: boolean;
  /** This frame is the first drawn one: open it with today in view, before paint. */
  openAtToday: boolean;
}

/**
 * What the Timeline may draw. Catalysts are bundled but transcripts arrive
 * later and reach back to 2020, so a catalysts-only layout is a different
 * page (2025 onwards, a different row count) that would then jump. Nothing is
 * laid out until the history has settled and the board is measured; the first
 * frame drawn is the final one. Once positioned, later refreshes and resizes
 * never move the reader again. A failed load still draws the catalysts, with
 * the error beside them.
 */
export function timelineFrame(load: TimelineLoadState, width: number, positioned: boolean): TimelineFrame {
  const settled = load !== "loading";
  const rows = settled && width > 0;
  return { loader: !settled, rows, openAtToday: rows && !positioned };
}

export interface OpeningScroll {
  /** The scroller's full content height. */
  content: number;
  /** The scroller's visible height. */
  viewport: number;
  /** Top of today's row, in the scroller's content. */
  todayTop: number;
  /** Height of today's row. */
  todayHeight: number;
}

/**
 * Where the board opens. The latest end, when today's row shows there whole
 * (a wide screen with few rows ahead). Otherwise, as on a phone where the
 * rows ahead fill the screen, today's row is centred; a row taller than the
 * screen keeps its track and TODAY label in view.
 */
export function openingScrollTop({ content, viewport, todayTop, todayHeight }: OpeningScroll): number {
  const end = Math.max(0, content - viewport);
  const todayBottom = todayTop + todayHeight;
  if (todayTop >= end && todayBottom <= end + viewport) return end;
  const target = todayHeight > viewport ? todayBottom - viewport : todayTop - (viewport - todayHeight) / 2;
  return Math.round(Math.min(end, Math.max(0, target)));
}

export interface TimelineGeometry {
  pad: number;
  perRow: number;
  spacing: number;
}

export function timelineGeometry(width: number, count: number): TimelineGeometry {
  const pad = Math.min(100, Math.max(36, Math.round(width / 5)));
  const perRow = columnsForWidth(width, count, {
    padding: pad,
    minSpacing: 92,
    minPerRow: 2,
  });
  const spacing = perRow > 1 ? (width - 2 * pad) / (perRow - 1) : 0;
  return { pad, perRow, spacing };
}

export interface PositionedEvent<E extends TemporalEvent> {
  placed: PlacedEvent<E>;
  time: NormalizedTimelineTime;
}

export function layoutTimeline<E extends TemporalEvent>(
  input: readonly E[],
  todayKey: string,
  perRowWanted: number,
): TimelineLayout<E> {
  assertTimelineWhen({ kind: "day", date: todayKey });

  // Chronological by representative anchor, keeping source order for ties.
  const events = input
    .map((event, order) => ({ event, order, time: normalizeTimelineTime(event.when) }))
    .sort((a, b) =>
      a.time.anchor < b.time.anchor ? -1 : a.time.anchor > b.time.anchor ? 1 : a.order - b.order,
    );

  const perRow = Math.max(1, Math.floor(perRowWanted));
  const rowCount = Math.max(1, Math.ceil(events.length / perRow));
  // Keep the latest row full. Any short row belongs at the beginning of the
  // history, so the final 2027/2028 stretch occupies the whole bottom track.
  const firstRowCount = events.length === 0 ? 0 : events.length % perRow || perRow;
  const rows: TimelineRow[] = Array.from({ length: rowCount }, (_, index) => ({
    index,
    reversed: (rowCount - 1 - index) % 2 === 0,
    count: index === 0 ? firstRowCount : perRow,
  }));

  const columnOf = (row: number, step: number) => (rows[row].reversed ? perRow - 1 - step : step);
  const nextIndex = events.findIndex(({ time }) => time.end >= todayKey);

  const positioned: PositionedEvent<E>[] = events.map(({ event, time }, index) => {
    const row = index < firstRowCount ? 0 : 1 + Math.floor((index - firstRowCount) / perRow);
    const step = index < firstRowCount ? index : (index - firstRowCount) % perRow;
    const column = columnOf(row, step);
    return {
      placed: {
        event,
        index,
        row,
        step,
        column,
        level: (column % 3) as 0 | 1 | 2,
        state: time.end < todayKey ? "past" : time.start <= todayKey ? "today" : "upcoming",
        next: index === nextIndex,
      },
      time,
    };
  });

  return {
    perRow,
    rows,
    events: positioned.map(({ placed }) => placed),
    today: placeToday(positioned, todayKey, columnOf),
    years: yearMarks(positioned, columnOf),
  };
}

function placeToday<E extends TemporalEvent>(
  events: readonly PositionedEvent<E>[],
  todayKey: string,
  columnOf: (row: number, step: number) => number,
): TimelineMark {
  if (events.length === 0) return { row: 0, column: -0.5 };
  const on = events.find(({ time }) => time.anchor === todayKey);
  if (on) return { row: on.placed.row, column: on.placed.column };

  const after = events.findIndex(({ time }) => time.anchor > todayKey);
  if (after === 0) return { row: 0, column: columnOf(0, -0.5) };
  const before = events[(after === -1 ? events.length : after) - 1];
  if (after === -1) {
    return {
      row: before.placed.row,
      column: columnOf(before.placed.row, before.placed.step + 0.5),
    };
  }

  const next = events[after];
  const span = daysBetween(before.time.anchor, next.time.anchor);
  const frac = span > 0 ? daysBetween(before.time.anchor, todayKey) / span : 0.5;
  if (next.placed.row === before.placed.row) {
    return {
      row: before.placed.row,
      column: columnOf(before.placed.row, before.placed.step + frac),
    };
  }
  // The gap spans a turn of the track: sit just past the earlier event or
  // just before the later one, whichever today is nearer.
  return frac < 0.5
    ? {
        row: before.placed.row,
        column: columnOf(before.placed.row, before.placed.step + 0.5),
      }
    : { row: next.placed.row, column: columnOf(next.placed.row, next.placed.step - 0.5) };
}

export { daysBetween, normalizeTimelineTime, eventAnchor, eventDisplay, eventDisplayYear } from "../timelineDates";

export { EVENT_CARD_MAX_WIDTH, type EventCardWidthLimits, eventCardWidthLimits, estimateEventCardWidth, placeEventCardOffsets } from "../timelineCards";

export { chooseTodayLabelOffset } from "../timelineMarks";
