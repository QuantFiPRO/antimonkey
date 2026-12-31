// The grid, editor preview and PNG capture all use this day-cell markup and CSS.
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { CalendarEventMarker } from "./events/CalendarEventMarker";
import { DAY_HEADERS, getEventType, type DayCell } from "../grid/shared/calendarShared";
import { positionCalendarOpex } from "../../../../utils/features/calendar/calendarCellLayout";
import type { ImageFocus } from "../../../../utils/features/calendar/imageFocus";
import { CellImages } from "./CellImages";

export interface CellEvent {
  id: string;
  event: string;
  notes: string;
  type: string;
  imageSrc?: string | null;
  /** Every image, in order (falls back to `imageSrc`), and each one's crop text. */
  imageSrcs?: string[];
  imageFoci?: string[];
}

/** An insider trade's headline with its share count picked out, e.g. "buys **5,000 shares**". */
function InsiderTradeTitle({ text }: { text: string }) {
  const match = /\d[\d,.]*\s*[km]?\s*shares?\b/i.exec(text);
  if (!match) return <>{text}</>;
  const end = match.index + match[0].length;
  return <>{text.slice(0, match.index)}<span className="cal-zoom-trade-qty">{match[0]}</span>{text.slice(end)}</>;
}

export function ZoomDayCell({ cell, events, style, className, onClick, onImageClick, imageEditor }: {
  cell: DayCell;
  events: CellEvent[];
  style?: CSSProperties;
  className?: string;
  onClick?: () => void;
  onImageClick?: (src: string, alt: string) => void;
  /** The editor preview: this event's images can each be dragged to set their crop. */
  imageEditor?: { id: string; onChange: (index: number, focus: ImageFocus) => void };
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const isWeekend = cell.dayOfWeek === 0 || cell.dayOfWeek === 6;
  const isClosed = isWeekend || !!cell.holiday;
  const hasEvents = events.length > 0;
  // A price target leads its day; everything else keeps its order.
  const ordered = [...events].sort((a, b) => Number(getEventType(b) === "pt") - Number(getEventType(a) === "pt"));
  // Titled, image-free events keep their note at the foot of the cell, the way
  // an image day does; a price target's level stays inside its box.
  const footNotes = ordered.filter((ev) => !ev.imageSrc && ev.event.trim() && ev.notes.trim() && getEventType(ev) !== "pt");
  const dp = cell.price;

  // Measure real text rather than guessing from character counts. The badge is
  // absolutely positioned, so placing it cannot change the note's wrapping.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const note = root.querySelector<HTMLElement>(".cal-zoom-note");
    const position = () => positionCalendarOpex(root);
    position();
    const observer = new ResizeObserver(position);
    observer.observe(root);
    if (note) observer.observe(note);
    const content = root.querySelector<HTMLElement>(".cal-zoom-events");
    if (content) observer.observe(content);
    content?.addEventListener("scroll", position);
    return () => { observer.disconnect(); content?.removeEventListener("scroll", position); };
  }, [cell.opex, events]);

  const classes = [
    "cal-zoom-cell",
    isClosed ? "cal-zoom-weekend" : "",
    hasEvents && !isClosed ? "cal-zoom-has-event" : "",
    onClick ? "cal-zoom-cell-clickable" : "",
    className ?? "",
  ].filter(Boolean).join(" ");

  return (
    <div ref={rootRef} className={classes} style={style} role={onClick ? "group" : undefined} aria-label={onClick ? `Day ${cell.day}` : undefined} onClick={onClick}>
      <div className="cal-zoom-cell-top">
        {onClick ? <button type="button" className={`cal-zoom-day-open cal-zoom-day-num${isClosed ? " cal-zoom-day-num-muted" : ""}`}
          aria-label={`Open day ${cell.day}`} onClick={event => { event.stopPropagation(); onClick(); }}>{cell.day}</button>
          : <span className={`cal-zoom-day-num${isClosed ? " cal-zoom-day-num-muted" : ""}`}>{cell.day}</span>}
        <span className="cal-agenda-weekday">{DAY_HEADERS[cell.dayOfWeek]}</span>
        {dp && <div className="cal-zoom-cell-center"><span className="cal-zoom-price">${dp.close.toFixed(2)}</span></div>}
        {dp && dp.pctChange !== 0 && (
          <span className={`cal-zoom-pct-chip ${dp.pctChange > 0 ? "cal-zoom-pct-up" : "cal-zoom-pct-down"}`}>
            {dp.pctChange > 0 ? "+" : ""}{dp.pctChange.toFixed(2)}%
          </span>
        )}
      </div>
      {cell.holiday && !hasEvents && <div className="cal-zoom-holiday">{cell.holiday}</div>}
      {isWeekend && !cell.holiday && !hasEvents && <div className="cal-zoom-closed">Market Closed</div>}
      {hasEvents && <div className="cal-zoom-events">
        {ordered.map((ev) => {
          const kind = getEventType(ev);
          const trade = kind === "insider_buy" ? "buy" : kind === "insider_sell" ? "sell" : null;
          const chip = ["pt", "interview", "investor", "tung", "earnings", "13f"].includes(kind);
          const hasTitle = Boolean(ev.event.trim());
          const targetNote = kind === "pt" && !ev.imageSrc && hasTitle && ev.notes.trim();
          return <div key={ev.id} className={`cal-zoom-event${ev.imageSrc ? " cal-zoom-event-with-image" : ""}`}>
            {hasTitle && <div className={`cal-zoom-event-row${trade ? ` cal-zoom-event-insider cal-zoom-event-insider-${trade}` : chip ? ` cal-zoom-event-${kind}` : ""}`}>
              {trade ? <span className={`cal-zoom-marker cal-zoom-trade-marker cal-zoom-trade-marker-${trade}`} aria-hidden="true" />
                : !chip && <CalendarEventMarker type={ev.type} className="cal-zoom-marker" />}
              <span className="cal-zoom-event-copy">
                <span className={`cal-zoom-event-text${chip ? ` cal-zoom-event-text-${kind}` : ""}`}>{trade ? <InsiderTradeTitle text={ev.event} /> : ev.event}</span>
                {targetNote && <span className="cal-zoom-note cal-zoom-note-target">{ev.notes}</span>}
              </span>
            </div>}
            {ev.imageSrc && <CellImages srcs={ev.imageSrcs?.length ? ev.imageSrcs : [ev.imageSrc]} foci={ev.imageFoci ?? []} alt={ev.event}
              onOpen={onImageClick ? (src) => onImageClick(src, ev.event) : undefined}
              onFocusChange={imageEditor?.id === ev.id ? imageEditor.onChange : undefined} />}
            {(ev.imageSrc || !hasTitle) && ev.notes.trim() && <div className="cal-zoom-note cal-zoom-note-below">{ev.notes}</div>}
          </div>;
        })}
        {footNotes.length > 0 && <div className="cal-zoom-foot-notes">
          {footNotes.map((ev) => <div key={ev.id} className="cal-zoom-note cal-zoom-note-foot">{ev.notes}</div>)}
        </div>}
      </div>}
      {cell.isToday && <span className="cal-zoom-today-chip">Today</span>}
      {cell.opex && <span className="cal-zoom-opex">OPEX</span>}
    </div>
  );
}
