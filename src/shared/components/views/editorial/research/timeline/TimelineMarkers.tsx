import type { CSSProperties } from "react";
import type { TimelineEntry } from "../../../../../data/editorial/timeline/timelineSources";
import { eventDisplay,eventDisplayYear,type EventCardWidthLimits,type PlacedEvent } from "../../../../../utils/features/editorial/timeline/layout/timelineLayout";

const CARD_H = 48;
/** Stem under a level-0 card; each level up adds a card and a gap. */
const STEM_BASE = 12;
const LEVEL_STEP = CARD_H + 6;
/** Top edge of the track inside a row. */
export const LINE_Y = STEM_BASE + 2 * LEVEL_STEP + CARD_H + 4;
export const TRACK = 3;
/** Room under the track for the TODAY marker and the year ticks. */
export const ROW_H = LINE_Y + TRACK + 38;

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** "2025-09-23" → "SEP 23". Read from the string, so no time zone can move the day. */
const monthDay = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`;

export function EventCard({
  placed,
  x,
  cardOffset,
  widthLimits,
  onOpen,
}: {
  placed: PlacedEvent<TimelineEntry>;
  x: number;
  cardOffset: number;
  widthLimits: EventCardWidthLimits;
  onOpen?: () => void;
}) {
  const { event, state, level } = placed;
  const stem = STEM_BASE + level * LEVEL_STEP;
  const display = eventDisplay(event);
  const year = eventDisplayYear(event);
  const certainty = event.certainty === "estimated" ? "EST." : event.certainty === "target" ? "TARGET" : null;
  const Card = onOpen ? "button" : "div";
  return (
    <div
      className={`timeline-event ${state} ${event.certainty}${placed.next ? " next" : ""}`}
      style={{
        left: x,
        top: LINE_Y - stem - CARD_H,
        height: CARD_H + stem,
        transform: `translateX(calc(-50% + ${cardOffset}px))`,
        "--timeline-card-min-width": `${widthLimits.min}px`,
        "--timeline-card-max-width": `${widthLimits.max}px`,
      } as CSSProperties}
      role="listitem"
      aria-label={`${display}${year ? ` ${year}` : ""}: ${event.title}${certainty ? ` (${event.certainty})` : ""}${state === "past" ? " (past)" : ""}`}
    >
      <Card className={`timeline-card${onOpen ? " timeline-transcript-card" : ""}`} style={{ height: CARD_H }} onClick={onOpen}
        aria-label={onOpen ? `Read ${event.title}` : undefined}>
        <div className="timeline-date">
          <span className="timeline-date-day">{display}</span>
          {year && <span className="timeline-date-year">{year}</span>}
          {certainty && <span className="timeline-certainty">{certainty}</span>}
          {onOpen && <span className="timeline-certainty">TRANSCRIPT</span>}
        </div>
        <div className="timeline-title" title={event.detail ?? event.title}>{event.title}</div>
      </Card>
      <div className="timeline-stem" style={{ height: stem, transform: `translateX(${-cardOffset}px)` }} />
      <div
        className="timeline-dot"
        style={{ top: CARD_H + stem + TRACK / 2 - 4.5, transform: `translateX(${-cardOffset}px)` }}
      />
    </div>
  );
}

export function TodayMarker({
  x,
  dayKey,
  labelOffset,
}: {
  x: number;
  dayKey: string;
  labelOffset: number;
}) {
  return (
    <div className="timeline-today" style={{ left: x, top: LINE_Y + TRACK }} aria-hidden="true">
      <span className="timeline-today-bar" />
      {labelOffset !== 0 && (
        <span
          className="timeline-today-link"
          style={{
            left: Math.min(0, labelOffset),
            width: Math.abs(labelOffset),
          }}
        />
      )}
      <span
        className="timeline-today-label"
        style={{ transform: `translateX(calc(-50% + ${labelOffset}px))` }}
      >
        TODAY · {monthDay(dayKey)}
      </span>
    </div>
  );
}
