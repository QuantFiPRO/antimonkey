import { calendarDayAction,type DayCell,type MonthData } from "../../grid/shared/calendarShared";
import type { TimelineEditing } from "../../../../../support/pageData/contract";

interface CreateCalendarDayActionsOptions {
  zoomed: MonthData | null;
  listDay: number | null;
  form: { day: number; editingId: string | null; } | null;
  gridRef: React.RefObject<HTMLDivElement | null>;
  setCellSize: React.Dispatch<React.SetStateAction<{ width: number; height: number; } | null>>;
  setListDay: React.Dispatch<React.SetStateAction<number | null>>;
  setForm: React.Dispatch<React.SetStateAction<{ day: number; editingId: string | null; } | null>>;
  editing: TimelineEditing | undefined;
}

export function createCalendarDayActions({
  zoomed, listDay, form, gridRef, setCellSize, setListDay, setForm, editing,
}: CreateCalendarDayActionsOptions) {
  // so the cell must be re-derived to keep the modal's event list current.
  const cellFor = (day: number | null) =>
    day && zoomed ? zoomed.days.find((d) => d?.day === day) ?? null : null;
  const listCell = cellFor(listDay);
  const formCell = cellFor(form?.day ?? null);

  const measureCell = () => {
    const probe = gridRef.current?.querySelector(".cal-zoom-cell:not(.cal-zoom-blank)");
    const rect = probe?.getBoundingClientRect();
    setCellSize(rect ? { width: rect.width, height: rect.height } : null);
  };

  const openForm = (day: number, editingId: string | null) => {
    measureCell();
    setListDay(null);
    setForm({ day, editingId });
  };

  const openDay = (cell: DayCell) => {
    const action = calendarDayAction(Boolean(editing), cell.events.length);
    if (action === "add") {
      openForm(cell.day, null);
    } else if (action === "edit") {
      openForm(cell.day, cell.events[0].id);
    } else if (action === "list") {
      measureCell();
      setListDay(cell.day);
    }
  };

  return {
    listCell, formCell, openForm, openDay,
  };
}
