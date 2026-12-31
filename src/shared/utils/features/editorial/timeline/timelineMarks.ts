import type { TemporalEvent,PositionedEvent,YearMark } from "./layout/timelineLayout";

export function yearMarks<E extends TemporalEvent>(
  events: readonly PositionedEvent<E>[],
  columnOf: (row: number, step: number) => number,
): YearMark[] {
  const marks: YearMark[] = [];
  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1];
    const cur = events[i];
    const year = cur.time.year;
    if (year === prev.time.year) continue;
    marks.push(
      cur.placed.row === prev.placed.row
        ? {
            row: cur.placed.row,
            column: (prev.placed.column + cur.placed.column) / 2,
            year,
          }
        : {
            row: cur.placed.row,
            column: columnOf(cur.placed.row, cur.placed.step - 0.5),
            year,
          },
    );
  }
  return marks;
}

export function chooseTodayLabelOffset(
  anchorX: number,
  labelWidth: number,
  boardWidth: number,
  obstacleCenters: readonly number[],
  clearRadius = 18,
): number {
  const halfWidth = labelWidth / 2;
  const minOffset = halfWidth - anchorX;
  const maxOffset = boardWidth - halfWidth - anchorX;
  const bounded = (offset: number) => Math.max(minOffset, Math.min(maxOffset, offset));
  const centered = bounded(0);
  const candidates = [centered];

  for (let distance = 8; distance <= 48; distance += 8) {
    for (const offset of [bounded(-distance), bounded(distance)]) {
      if (!candidates.includes(offset)) candidates.push(offset);
    }
  }

  for (const offset of candidates) {
    const center = anchorX + offset;
    if (obstacleCenters.every((obstacle) => Math.abs(center - obstacle) >= clearRadius)) return offset;
  }

  return centered;
}
