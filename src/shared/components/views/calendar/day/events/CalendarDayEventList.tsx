import type { TimelineRecord } from "../../../../../support/model/types";
import { CalendarEventMarker } from "./CalendarEventMarker";
import { AmButton } from "../../../../ui";
import type { DayCell } from "../../grid/shared/calendarShared";

interface RenderCalendarDayEventListOptions {
  cell: DayCell;
  editingId: string | null;
  loadForEdit: (rec: TimelineRecord) => void;
}

/**
 * The day's other events, one compact row each, to switch the form to. The
 * open event is shown by the form itself, so a day with only that event has
 * no list at all.
 */
export function renderCalendarDayEventList({ cell, editingId, loadForEdit }: RenderCalendarDayEventListOptions) {
  if (!cell.events.some((ev) => ev.id !== editingId)) return null;
  return (
    <div className="cal-event-list">
      {cell.events.map((ev) => (
        <div key={ev.id} className={`cal-event-row${editingId === ev.id ? " cal-event-row-active" : ""}`}>
          <AmButton className="cal-event-open" onClick={() => loadForEdit(ev)}>
            <CalendarEventMarker type={ev.type} />
            <span className="cal-event-label">{ev.event || ev.notes || <em>Untitled event</em>}</span>
          </AmButton>
        </div>
      ))}
    </div>
  );
}
