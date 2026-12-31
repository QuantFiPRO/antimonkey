import { useCallback,useLayoutEffect,useRef,useState } from "react";
import { ExportDialog,ExportTitleField,ExportVisibility } from "../../../charts/export/ExportControls";
import { downloadImageExport,type CalendarImageExport,type CalendarImagePreview } from "../../../../utils/ui/export/image/imageExport";
import { saveCalendarImageOptions,type CalendarImageOptions } from "../../../../utils/features/calendar/export/calendarExport";

const CALENDAR_TOGGLES: { key: Exclude<keyof CalendarImageOptions, "title">; label: string; hint: string }[] = [
  { key: "logo", label: "Logo", hint: "USAC mark in the header" },
  { key: "legend", label: "Legend", hint: "Event type labels above the calendar" },
  { key: "grid", label: "Grid", hint: "Calendar gridlines" },
  { key: "weekdays", label: "Day labels", hint: "Day names above the grid" },
  { key: "weekends", label: "Weekends", hint: "Saturday and Sunday columns; turn off for Monday–Friday only" },
  { key: "prices", label: "Prices", hint: "Daily closing prices" },
  { key: "change", label: "Change", hint: "Daily percentage change badges" },
  { key: "images", label: "Images", hint: "Event photographs and attachments" },
  { key: "notes", label: "Notes", hint: "Notes beneath or beside event headlines" },
  { key: "today", label: "Today", hint: "Today indicator in the current month" },
];

/** Update a stable DOM preview; reserve the expensive 4K rasterization for Save. */
export function CalendarExportPreview({ calendar, onClose }: { calendar: CalendarImageExport; onClose: () => void }) {
  const [options, setOptions] = useState<CalendarImageOptions>(calendar.defaults);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewRef = useRef<CalendarImagePreview | null>(null);
  const activeRef = useRef(true);
  const savingRef = useRef(false);

  const fit = useCallback(() => {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    const preview = previewRef.current;
    if (!viewport || !stage || !preview) return;
    stage.style.transform = "none";
    const { width, height } = preview.element.getBoundingClientRect();
    if (!(width > 0 && height > 0)) return;
    const scale = Math.min(1, viewport.clientWidth / width, Math.min(window.innerHeight * 0.58, 640) / height);
    stage.style.transform = `scale(${scale})`;
    stage.style.left = `${Math.max(0, (viewport.clientWidth - width * scale) / 2)}px`;
    viewport.style.height = `${height * scale}px`;
  }, []);

  useLayoutEffect(() => {
    activeRef.current = true;
    const preview = calendar.createPreview();
    previewRef.current = preview;
    stageRef.current?.append(preview.element);
    const observer = new ResizeObserver(fit);
    if (viewportRef.current) observer.observe(viewportRef.current);
    window.addEventListener("resize", fit);
    return () => {
      activeRef.current = false;
      previewRef.current = null;
      observer.disconnect();
      window.removeEventListener("resize", fit);
      preview.element.remove();
    };
  }, [calendar, fit]);

  useLayoutEffect(() => {
    // OPEX geometry is measured at the export's native CSS size, before scaling.
    if (stageRef.current) stageRef.current.style.transform = "none";
    previewRef.current?.update(options);
    fit();
  }, [calendar, options, fit]);

  const update = useCallback(<K extends keyof CalendarImageOptions>(key: K, value: CalendarImageOptions[K]) => {
    if (savingRef.current) return;
    setOptions(current => current[key] === value ? current : { ...current, [key]: value });
  }, []);
  const close = () => { activeRef.current = false; onClose(); };
  const save = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const blob = await calendar.render(options);
      if (!activeRef.current) return;
      downloadImageExport({ blob, filename: calendar.filename });
      saveCalendarImageOptions(options);
      close();
    } catch (failure) {
      if (!activeRef.current) return;
      console.error("Calendar export failed:", failure);
      setError("Could not save the calendar image. Please try Save again.");
    } finally {
      savingRef.current = false;
      if (activeRef.current) setSaving(false);
    }
  };

  return (
    <ExportDialog filename={calendar.filename} wide bodyClassName="calendar-export-preview-body"
      error={error} saving={saving} onSave={save} onClose={close} options={
        <fieldset className="chart-export-options calendar-export-options" disabled={saving} aria-label="Calendar image options">
          <ExportTitleField value={options.title} placeholder="Calendar title" onChange={value => update("title", value)} />
          <ExportVisibility choices={CALENDAR_TOGGLES} values={options} onToggle={key => update(key, !options[key])} />
        </fieldset>
      }>
      <div ref={viewportRef} className="calendar-export-live-viewport" role="img" aria-label={calendar.filename}>
        <div ref={stageRef} className="calendar-export-live-stage" aria-hidden="true" inert />
      </div>
    </ExportDialog>
  );
}
