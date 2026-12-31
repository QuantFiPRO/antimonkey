import { useEffect,useMemo,useRef,useState } from "react";
import { createTimelineEvent,deleteTimelineEvent,timelineImageUrl,timelineSaveError,updateTimelineEvent } from "../../../../../../desktop/api/pocketbase/pocketbase";
import type { TimelineDraft,TimelineRecord } from "../../../../../support/model/types";
import { timelineDateString,timelineTimeValue } from "../../../../../utils/features/calendar/calendarDate";
import { cellImages } from "../../../../../utils/features/calendar/calendarCellImages";
import { DEFAULT_EVENT_TYPE,getEventType,type DayCell } from "../../grid/shared/calendarShared";
import type { CellEvent } from "../ZoomDayCell";
import { useDraftImages } from "./useDraftImages";
import { showAppToast } from "../../../../../utils/ui/toast";

interface UseCalendarDayDraftOptions {
  initialEditingId: string | null;
  cell: DayCell;
  dateKey: string;
  onUpdated: (rec: TimelineRecord) => void;
  onCreated: (rec: TimelineRecord) => void;
  onClose: () => void;
  onDeleted: (id: string) => void;
}

let pendingCount = 0;
const imageUrl = (record: TimelineRecord, name: string) => timelineImageUrl({ ...record, image: name });

export function useCalendarDayDraft({
  initialEditingId, cell, dateKey, onUpdated, onCreated, onClose, onDeleted,
}: UseCalendarDayDraftOptions) {
  const opened = initialEditingId ? cell.events.find((event) => event.id === initialEditingId) ?? null : null;
  const [editingId, setEditingId] = useState<string | null>(opened?.id ?? null);
  const [eventText, setEventText] = useState(opened?.event ?? "");
  const [notes, setNotes] = useState(opened?.notes ?? "");
  const [details, setDetails] = useState(opened?.details ?? "");
  const [type, setType] = useState<string>(opened ? getEventType(opened) : DEFAULT_EVENT_TYPE);
  const [time, setTime] = useState(opened ? timelineTimeValue(opened.date) : "");
  // A saved event opens read-only; the pencil turns its fields into inputs.
  const [editMode, setEditMode] = useState(!opened);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const editing = editingId ? cell.events.find((e) => e.id === editingId) ?? null : null;
  const images = useDraftImages({ editing, saving, setError, url: imageUrl });
  const draftImage = images.images[0]?.src ?? null;
  const sameText = (a: string, b: string) => a.replace(/\r\n?/g, "\n") === b.replace(/\r\n?/g, "\n");
  const hasChanges = editing !== null && (
    !sameText(eventText, editing.event) || !sameText(notes, editing.notes)
    || !sameText(details, editing.details ?? "") || type !== getEventType(editing)
    || time !== timelineTimeValue(editing.date) || images.changed
  );
  const hasContent = Boolean(eventText.trim() || notes.trim() || details.trim() || draftImage);
  // Updates may deliberately clear a field. Creates still need some content.
  const canSave = editMode && !saving && !images.processing && (editingId ? hasChanges : hasContent);

  const resetForm = () => {
    images.load(null);
    setEditingId(null);
    setEventText("");
    setNotes("");
    setDetails("");
    setType(DEFAULT_EVENT_TYPE);
    setTime("");
    setError("");
    setEditMode(true);
  };

  const loadForEdit = (rec: TimelineRecord) => {
    images.load(rec);
    setEditingId(rec.id);
    setEventText(rec.event);
    setNotes(rec.notes);
    setDetails(rec.details ?? "");
    setType(getEventType(rec));
    setTime(timelineTimeValue(rec.date));
    setError("");
    setConfirmId(null);
    setEditMode(false);
  };

  /** A paste, drop or pick adds its images to the event's; it never replaces them. */
  const stageImages = (files: File[]) => {
    if (files.length) setEditMode(true);
    images.add(files);
  };

  // Optimistic: the grid shows the change and the dialog closes at once. The
  // write finishes in the background; if PocketBase refuses it the grid rolls
  // back and a toast says why.
  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError("");
    const draft: TimelineDraft = {
      event: eventText.trim(),
      notes: notes.trim(),
      type,
      date: timelineDateString(dateKey, time),
      details: details.trim(),
    };
    const change = images.change;
    const keepFocus = images.keepFocus;
    const original = editing;
    // New uploads have no PocketBase file name yet; they appear once saved.
    const kept = images.images.flatMap((image) => image.saved ? [image.saved] : []);
    const provisional: TimelineRecord = original
      ? { ...original, ...draft, image: kept[0] ?? "", images: kept }
      : { id: `pending-${++pendingCount}`, collectionId: "", created: "", updated: "", image: "", images: [], ...draft };
    if (original) onUpdated(provisional);
    else onCreated(provisional);
    onClose();
    const rec = original
      ? await updateTimelineEvent(original.id, draft, change)
      : await createTimelineEvent(draft, change ?? undefined);
    setSaving(false);
    if (!rec) {
      if (original) onUpdated(original);
      else onDeleted(provisional.id);
      const reason = timelineSaveError();
      showAppToast(`Could not save "${draft.event || "the event"}" to PocketBase${reason ? `: ${reason}` : ""}`, "error", 10000);
      return;
    }
    keepFocus(rec);
    if (original) onUpdated(rec);
    else {
      onDeleted(provisional.id);
      onCreated(rec);
    }
    showAppToast(original ? "Event saved" : "Event added");
  };

  const remove = async (id: string) => {
    setBusyId(id);
    const ok = await deleteTimelineEvent(id);
    setBusyId(null);
    setConfirmId(null);
    if (!ok) {
      setError("Could not delete from PocketBase.");
      return;
    }
    if (editingId === id) resetForm();
    onDeleted(id);
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  const canSaveRef = useRef(canSave);
  canSaveRef.current = canSave;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSaveRef.current) {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // What the cell would look like right now: the day's saved events, with the
  // in-progress one substituted in place (edit) or appended (create).
  const draftImages = images.images;
  const previewEvents: CellEvent[] = useMemo(() => {
    const saved = cell.events.map((ev) => ({ ...ev, ...cellImages(ev, timelineImageUrl) }));
    const hasDraft = Boolean(eventText.trim() || notes.trim() || draftImages.length);
    if (!hasDraft) return saved;
    const draft: CellEvent = {
      id: editingId ?? "__draft__",
      event: eventText,
      notes,
      type,
      imageSrc: draftImages[0]?.src ?? null,
      imageSrcs: draftImages.map((image) => image.src),
      imageFoci: draftImages.map((image) => image.focus),
    };
    return editingId
      ? saved.map((ev) => (ev.id === editingId ? draft : ev))
      : [...saved, draft];
  }, [cell.events, editingId, eventText, notes, type, draftImages]);

  return {
    editingId, eventText, setEventText, notes, setNotes, details, setDetails, type, setType, time,
    setTime, dragActive, setDragActive, error, setError, saving, busyId, confirmId, setConfirmId, fileRef,
    draftImage, images, canSave, resetForm, loadForEdit, stageImages, save, remove, previewEvents,
    editMode, setEditMode,
  };
}
