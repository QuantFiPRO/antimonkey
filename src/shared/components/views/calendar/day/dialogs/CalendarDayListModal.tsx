import { useState } from "react";
import type { TimelineRecord } from "../../../../../support/model/types";
import { CalendarEventDetails } from "../events/CalendarEventDetails";
import { timelineTimeValue } from "../../../../../utils/features/calendar/calendarDate";
import { MONTH_NAMES, type DayCell } from "../../grid/shared/calendarShared";
import { CalendarEventMarker } from "../events/CalendarEventMarker";
import { AmButton, AmModal } from "../../../../ui";
import { TrashIcon } from "../../../../ui/forms/TrashIcon";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function longDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${MONTH_NAMES[m - 1]} ${d} ${y}`;
}

export function CalendarDayListModal({
  cell,
  dateKey,
  onClose,
  imageUrl,
  editing,
}: {
  cell: DayCell;
  dateKey: string;
  onClose: () => void;
  imageUrl: (event: TimelineRecord) => string | null;
  /** Edit and delete controls; absent on the read-only public calendar. */
  editing?: {
    onEdit: (event: TimelineRecord) => void;
    deleteEvent: (id: string) => Promise<boolean>;
    onDeleted: (id: string) => void;
  };
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const remove = async (id: string) => {
    setBusyId(id);
    const ok = editing ? await editing.deleteEvent(id) : false;
    setBusyId(null);
    setConfirmId(null);
    if (!ok) {
      setError("Could not delete from PocketBase.");
      return;
    }
    editing?.onDeleted(id);
  };

  return (
    <AmModal onCancel={onClose} aria-label={longDate(dateKey)}>
      <div className="am-modal cal-day-modal cal-day-reader">
        <div className="am-modal-head">
          <h3 className="am-modal-title">{longDate(dateKey)}</h3>
        </div>
        <div className="cal-event-list cal-event-list-details">
          {cell.events.map((ev) => {
            const time = timelineTimeValue(ev.date);
            return (
              <div key={ev.id} className="cal-day-event">
                <div className="cal-event-row">
                  <div className="cal-event-open">
                    <CalendarEventMarker type={ev.type} />
                    <span className="cal-event-label">
                      {ev.event || <em>(no title)</em>}
                      {time ? <span className="cal-event-flag">{time}</span> : null}
                    </span>
                    {imageUrl(ev) && <span className="am-tag cal-event-flag">IMG</span>}
                  </div>
                  {!editing ? null : confirmId === ev.id ? (
                    <span className="cal-modal-confirm">
                      <AmButton className="am-btn am-btn-danger" disabled={busyId === ev.id} onClick={() => void remove(ev.id)}>
                        {busyId === ev.id ? "Deleting…" : "Delete?"}
                      </AmButton>
                      <AmButton className="am-btn" onClick={() => setConfirmId(null)}>Cancel</AmButton>
                    </span>
                  ) : (
                    <span className="cal-modal-confirm">
                      <AmButton className="am-btn" onClick={() => editing.onEdit(ev)}>Edit</AmButton>
                      <AmButton
                        className="am-icon-btn cal-modal-delete"
                        title="Delete this event"
                        aria-label="Delete this event"
                        onClick={() => setConfirmId(ev.id)}
                      >
                        <TrashIcon size={15} />
                      </AmButton>
                    </span>
                  )}
                </div>
                <CalendarEventDetails event={ev} imageSrc={imageUrl(ev)} />
              </div>
            );
          })}
        </div>
        {error && <div className="cal-modal-error" role="alert">{error}</div>}
        <div className="am-modal-foot">
          <AmButton className="am-btn am-btn-lg" onClick={onClose}>Close</AmButton>
        </div>
      </div>
    </AmModal>
  );
}
