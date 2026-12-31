import { UAMY_TIMELINE_EVENTS } from "../../../../../data/editorial/timeline/timelineEvents";
import { estimateEventCardWidth,eventCardWidthLimits,layoutTimeline,timelineGeometry as deriveTimelineGeometry } from "./timelineLayout";

export const TODAY = "2026-09-17";

export const BOARD_WIDTHS = Array.from({ length: 54 }, (_, index) => 380 + index * 20);

export function shippedTimelineGeometry(boardWidth: number, today = TODAY, events = UAMY_TIMELINE_EVENTS) {
  const { pad, perRow, spacing } = deriveTimelineGeometry(boardWidth, events.length);
  const layout = layoutTimeline(events, today, perRow);
  const limits = eventCardWidthLimits(boardWidth, spacing, perRow, pad);
  const xOf = (column: number) =>
    perRow > 1 ? Math.min(boardWidth, Math.max(0, pad + column * spacing)) : boardWidth / 2;
  const cards = layout.events.map((placed) => ({
    row: placed.row,
    level: placed.level,
    column: placed.column,
    anchorX: xOf(placed.column),
    width: estimateEventCardWidth(placed.event.title, limits.max),
  }));
  return { cards, layout, limits, pad, perRow, spacing, xOf };
}
