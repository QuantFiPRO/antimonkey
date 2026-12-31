import { IMAGE_ACCEPT } from "../../../../../utils/features/calendar/export/calendarImage";
import { EVENT_TYPES,type DayCell } from "../../grid/shared/calendarShared";
import { ZoomDayCell,type CellEvent } from "../ZoomDayCell";
import type { useDraftImages } from "./useDraftImages";
import { CalendarEventMarker } from "../events/CalendarEventMarker";
import { PaperclipIcon, PencilIcon } from "../../../editorial/operators/content/shell/ContentShared";
import { CalendarDayRead } from "./CalendarDayRead";
import { DraftImageStrip } from "./DraftImageStrip";
import { TrashIcon } from "../../../../ui/forms/TrashIcon";
import { Input,Select } from "antd";
import { AmButton } from "../../../../ui";

interface RenderCalendarDayFormOptions {
  eventText: string;
  setEventText: React.Dispatch<React.SetStateAction<string>>;
  notes: string;
  setNotes: React.Dispatch<React.SetStateAction<string>>;
  type: string;
  details: string;
  setDetails: React.Dispatch<React.SetStateAction<string>>;
  draftImage: string | null;
  fileRef: React.RefObject<HTMLInputElement | null>;
  setType: React.Dispatch<React.SetStateAction<string>>;
  time: string;
  setTime: React.Dispatch<React.SetStateAction<string>>;
  stageImages: (files: File[]) => void;
  cell: DayCell;
  previewEvents: CellEvent[];
  cellSize: { width: number; height: number; } | null;
  images: ReturnType<typeof useDraftImages>;
  error: string;
  editingId: string | null;
  editMode: boolean;
  setEditMode: (edit: boolean) => void;
  confirmId: string | null;
  setConfirmId: (id: string | null) => void;
  busyId: string | null;
  remove: (id: string) => Promise<void>;
}

/** Pencil to edit a saved event in place, and its delete with a confirm step. */
function EventTools({ id, editMode, setEditMode, confirmId, setConfirmId, busyId, remove }: {
  id: string; editMode: boolean; setEditMode: (edit: boolean) => void; confirmId: string | null;
  setConfirmId: (id: string | null) => void; busyId: string | null; remove: (id: string) => Promise<void>;
}) {
  if (confirmId === id) {
    return <div className="cal-modal-tools">
      <AmButton className="am-btn am-btn-danger" disabled={busyId === id} onClick={() => void remove(id)}>
        {busyId === id ? "Deleting…" : "Delete?"}
      </AmButton>
      <AmButton className="am-btn" onClick={() => setConfirmId(null)}>Cancel</AmButton>
    </div>;
  }
  return <div className="cal-modal-tools">
    {!editMode && <AmButton className="am-icon-btn" title="Edit event" aria-label="Edit event" onClick={() => setEditMode(true)}>
      <PencilIcon />
    </AmButton>}
    <AmButton className="am-icon-btn cal-modal-delete" title="Delete this event" aria-label="Delete this event" onClick={() => setConfirmId(id)}>
      <TrashIcon size={15} />
    </AmButton>
  </div>;
}

export function renderCalendarDayForm({
  eventText, setEventText, notes, setNotes, type, details, setDetails, draftImage, fileRef, setType,
  time, setTime, stageImages, cell, previewEvents, cellSize, images, error, editingId,
  editMode, setEditMode, confirmId, setConfirmId, busyId, remove,
}: RenderCalendarDayFormOptions) {
  return (<div className="am-modal-body">
          <div className="cal-modal-split">
            <div className="cal-modal-form">
              {editingId && !editMode && <EventTools id={editingId} editMode={editMode} setEditMode={setEditMode} confirmId={confirmId}
                setConfirmId={setConfirmId} busyId={busyId} remove={remove} />}
              {!editMode && <>
                <CalendarDayRead eventText={eventText} notes={notes} details={details} type={type} time={time} />
                <DraftImageStrip images={images.images} />
              </>}
              {editMode && <>
              <Input
                className="cal-modal-input cal-modal-event-input"
                autoFocus
                placeholder="Event…"
                value={eventText}
                onChange={(e) => setEventText(e.target.value)}
              />
              <Input.TextArea
                className="cal-modal-input cal-modal-notes"
                placeholder="Notes…"
                aria-label="Notes"
                autoSize={{ minRows: 3, maxRows: 16 }}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <div className={`cal-modal-details${type === "facebook" ? " cal-modal-details-facebook" : ""}`}>
                <Input.TextArea
                  className="cal-modal-input cal-modal-notes"
                  placeholder="Additional information…"
                  aria-label="Additional information"
                  autoSize={{ minRows: 3, maxRows: 16 }}
                  value={details}
                  maxLength={50000}
                  onChange={(e) => setDetails(e.target.value)}
                />
                {type === "facebook" && draftImage && <img className="cal-modal-details-thumb" src={draftImage} alt="Facebook attachment" />}
              </div>
              <DraftImageStrip images={images.images} onRemove={images.remove} />
              <div className="cal-modal-field-row">
                <AmButton
                  className="cal-modal-attach"
                  title="Attach image"
                  aria-label="Attach image"
                  onClick={() => fileRef.current?.click()}
                >
                  <PaperclipIcon />
                </AmButton>
                <div className="cal-modal-field cal-modal-select-wrap">
                  <CalendarEventMarker type={type} />
                  <Select
                    className="cal-modal-select am-select-bare"
                    aria-label="Event type"
                    value={type}
                    onChange={setType}
                    options={EVENT_TYPES.map((t) => ({ value: t.key, label: t.label }))}
                  />
                </div>
                <div className={`cal-modal-field cal-modal-time-wrap${time ? "" : " cal-modal-time-empty"}`}>
                  <Input
                    className="cal-modal-input cal-modal-time"
                    type="time"
                    aria-label="Time (optional)"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                  {!time && <span className="cal-modal-time-placeholder" aria-hidden="true">Time</span>}
                </div>
                {editingId && <EventTools id={editingId} editMode={editMode} setEditMode={setEditMode} confirmId={confirmId}
                  setConfirmId={setConfirmId} busyId={busyId} remove={remove} />}
              </div>
              </>}
              <input
                ref={fileRef}
                type="file"
                accept={IMAGE_ACCEPT}
                multiple
                style={{ display: "none" }}
                onChange={(e) => {
                  stageImages(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </div>

            <div className="cal-preview-block">
              <div className="am-caption">
                Day cell preview
              </div>
              <ZoomDayCell
                cell={cell}
                events={previewEvents}
                className="cal-preview-cell"
                imageEditor={draftImage && editMode ? {
                  id: editingId ?? "__draft__",
                  onChange: (index, focus) => { const image = images.images[index]; if (image) images.setFocus(image.key, focus); },
                } : undefined}
                style={{
                  width: cellSize?.width ?? 190,
                  height: cellSize?.height ?? 150,
                }}
              />
            </div>
          </div>

          {error && <div className="cal-modal-error" role="alert">{error}</div>}
        </div>);
}
