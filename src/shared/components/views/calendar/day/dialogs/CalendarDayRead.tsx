import { EVENT_TYPES } from "../../grid/shared/calendarShared";
import { CalendarEventMarker } from "../events/CalendarEventMarker";

/** A saved event shown as text; empty fields are left out. The pencil makes it editable. */
export function CalendarDayRead({ eventText, notes, details, type, time }: {
  eventText: string;
  notes: string;
  details: string;
  type: string;
  time: string;
}) {
  const label = EVENT_TYPES.find((entry) => entry.key === type)?.label ?? type;
  return (
    <div className="cal-modal-read">
      <div className="cal-modal-read-title">{eventText.trim() || <em>Untitled event</em>}</div>
      {notes.trim() && <p className="cal-modal-read-text">{notes}</p>}
      {details.trim() && <p className="cal-modal-read-text cal-modal-read-details">{details}</p>}
      <div className="cal-modal-read-meta">
        <CalendarEventMarker type={type} />
        <span>{label}</span>
        {time && <span>{time}</span>}
      </div>
    </div>
  );
}
