import { useCalendarDayDraft } from "./useCalendarDayDraft";
import { renderCalendarDayForm } from "./CalendarDayForm";
import { renderCalendarDayEventList } from "../events/CalendarDayEventList";
// Day-scoped CRUD for uamy_timeline. One dialog handles every event on a day, so
// entering three things on one date is one open instead of three.
//
// The preview is the point of this component: it renders ZoomDayCell — the exact
// component the grid uses — pinned to the measured pixel size of a real grid cell.
// Same classes, same size, so the object-fit crop shown here is the crop you get.
import {
IMAGE_TYPE_ERROR,imagesFromTransfer
} from "../../../../../utils/features/calendar/export/calendarImage";
import {
MONTH_NAMES,type CalendarDayModalProps
} from "../../grid/shared/calendarShared";
import { AmButton,AmModal } from "../../../../ui";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "2026-08-13" -> "Thursday, August 13 2026" (built from parts; never parsed as UTC). */
function longDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return `${WEEKDAYS[dow]}, ${MONTH_NAMES[m - 1]} ${d} ${y}`;
}

export function CalendarDayModal({
  cell,
  dateKey,
  cellSize,
  initialEditingId = null,
  onClose,
  onCreated,
  onUpdated,
  onDeleted,
}: CalendarDayModalProps) {
  const {
    editingId, eventText, setEventText, notes, setNotes, details, setDetails, type, setType, time,
    setTime, dragActive, setDragActive, error, setError, saving, busyId, confirmId, setConfirmId, fileRef,
    draftImage, images, canSave, resetForm, loadForEdit, stageImages, save, remove, previewEvents,
    editMode, setEditMode,
  } = useCalendarDayDraft({
    initialEditingId, cell, dateKey, onUpdated, onCreated, onClose, onDeleted,
  });
  return (
    <AmModal
      onCancel={onClose}
      classNames={{ mask: "am-modal-mask" }}
      aria-label="Calendar day"
    >
      <div
        className={`am-modal cal-day-modal${dragActive ? " cal-day-modal-drop" : ""}`}
        onPaste={(e) => {
          const files = imagesFromTransfer(e.clipboardData);
          if (files.length) {
            e.preventDefault();
            stageImages(files);
          }
        }}
        onDragEnter={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) setDragActive(true);
        }}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDragActive(true);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragActive(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const files = imagesFromTransfer(e.dataTransfer);
          if (files.length) stageImages(files);
          else setError(IMAGE_TYPE_ERROR);
        }}
      >
        <div className="am-modal-head">
          <h3 className="am-modal-title">{longDate(dateKey)}</h3>
        </div>

        {renderCalendarDayEventList({ cell, editingId, loadForEdit })}

        {renderCalendarDayForm({
          eventText, setEventText, notes, setNotes, type, details, setDetails, draftImage, fileRef,
          setType, time, setTime, stageImages, cell, previewEvents, cellSize, images, error, editingId,
          editMode, setEditMode, confirmId, setConfirmId, busyId, remove,
        })}

        <div className="am-modal-foot">
          {editMode && <span className="cal-modal-hint">
            <kbd className="am-kbd">Ctrl</kbd>
            <kbd className="am-kbd">Enter</kbd>
            {editingId ? "to update" : "to save"}
          </span>}
          {editingId && (
            <AmButton className="am-btn am-btn-lg" onClick={resetForm}>
              New event
            </AmButton>
          )}
          <AmButton className="am-btn am-btn-lg" onClick={onClose}>
            Close
          </AmButton>
          {editMode && <AmButton
            className="am-btn am-btn-lg am-btn-primary"
            disabled={!canSave}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : editingId ? "Save changes" : "Add event"}
          </AmButton>}
        </div>
      </div>
    </AmModal>
  );
}
