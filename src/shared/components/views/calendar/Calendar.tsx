import { renderCalendarMonthOverview } from "./grid/months/CalendarMonthOverview";
import { createCalendarDayActions } from "./day/export/calendarDayActions";
import { useCalendarMonths } from "./grid/months/useCalendarMonths";
import { useState,useRef,type CSSProperties,type ReactNode } from "react";
import type { DailyPrice,TimelineRecord } from "../../../support/model/types";
import { usePageData } from "../../../support/pageData/PageDataContext";
import {
DAY_HEADERS,
MONTH_NAMES,calendarDayAction,
gridRows
} from "./grid/shared/calendarShared";
import { ZoomDayCell } from "./day/ZoomDayCell";
import { ChevronLeft,ChevronRight } from "lucide-react";
import { CalendarDayListModal } from "./day/dialogs/CalendarDayListModal";
import { useGridCenteredNav } from "../../../utils/ui/layout/useGridCenteredNav";
import { AmButton,AmModal } from "../../ui";
import { Select } from "antd";
import { SPOTLIGHT_Z } from "./grid/shared/calendarShared";
import { PageToolbar } from "../../shell/navigation/toolbar/PageToolbar";
import { exportCalendar4K } from "../../../utils/features/calendar/export/calendarExport";
import { ExportButton } from "../../charts/export/ExportControls";
import { PageLoader } from "../../shell/loading/orb/LoadingOrb";
import { showAppToast } from "../../../utils/ui/toast";
import { cellImages } from "../../../utils/features/calendar/calendarCellImages";

export function Calendar({ modeSwitch }: { modeSwitch?: ReactNode }) {
  const data = usePageData();
  const editing = data.timelineEditing;
  const [events, setEvents] = useState<TimelineRecord[]>([]);
  const [prices, setPrices] = useState<Map<string, DailyPrice>>(new Map());
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [spotlightImage, setSpotlightImage] = useState<{ src: string; alt: string } | null>(null);
  const now = new Date();
  const currentMonthLabel = `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
  const [selectedMonth, setSelectedMonth] = useState<string | null>(currentMonthLabel);
  const [listDay, setListDay] = useState<number | null>(null);
  const [form, setForm] = useState<{ day: number; editingId: string | null } | null>(null);
  const [addDay, setAddDay] = useState<number | null>(null);
  const [cellSize, setCellSize] = useState<{ width: number; height: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const toolbarStartRef = useRef<HTMLDivElement>(null);
  const toolbarEndRef = useRef<HTMLDivElement>(null);

  const {
    months, activeMonths, zoomed, hasPrev, hasNext, goPrev, goNext,
  } = useCalendarMonths({
    data, setEvents, setPrices, setLoading, spotlightImage, setSpotlightImage, events, prices,
    selectedMonth, setSelectedMonth,
  });
  // Month nav centered over the grid's Wednesday column, whatever the rails do.
  const navPlacement = useGridCenteredNav(gridRef, navRef, toolbarStartRef, Boolean(zoomed) && !loading, toolbarEndRef);
  // The overview has nothing to put in a toolbar but the desktop mode switch.
  const overviewToolbar = modeSwitch && (
    <PageToolbar className="cal-toolbar cal-events-toolbar" label="Calendar controls">
      <div className="cal-toolbar-start">{modeSwitch}</div>
    </PageToolbar>
  );

  // The modal holds a day NUMBER, not a cell object: every save rebuilds `months`,
  const {
    listCell, formCell, openForm, openDay,
  } = createCalendarDayActions({
    zoomed, listDay, form, gridRef, setCellSize, setListDay, setForm, editing,
  });

  if (loading) {
    return (
      <>
        {overviewToolbar}
        {/* The orb alone: no calendar frame or title until the month can draw. */}
        <div className="calendar-page">
          <PageLoader label="Loading calendar" />
        </div>
      </>
    );
  }

  // ─── Zoomed single-month view ───
  if (zoomed) {
    const rows = gridRows(zoomed);
    // Add Event defaults to today when today is in this month, else the 1st.
    const monthDays = zoomed.days.flatMap((day) => (day ? [day.day] : []));
    const today = new Date();
    const preferredDay = zoomed.year === today.getFullYear() && zoomed.month === today.getMonth() && monthDays.includes(today.getDate())
      ? today.getDate()
      : monthDays[0];
    const addEventDay = addDay != null && monthDays.includes(addDay) ? addDay : preferredDay;
    return (
      <>
        <PageToolbar className="cal-toolbar cal-toolbar-centered cal-events-toolbar" label="Calendar controls">
          <div ref={toolbarStartRef} className="cal-toolbar-start">
            <AmButton className="cal-back-btn" onClick={() => setSelectedMonth(null)}>
              All
            </AmButton>
            {modeSwitch}
          </div>
          <div
            ref={navRef}
            className="cal-month-nav cal-month-nav-centered"
            style={{ left: navPlacement.navCenter ?? 0, visibility: navPlacement.navCenter === null ? "hidden" : "visible" }}
          >
            <AmButton
              className={`cal-nav-arrow${hasPrev ? "" : " cal-nav-arrow-disabled"}`}
              onClick={goPrev}
              disabled={!hasPrev}
              title="Previous month"
              aria-label="Previous month"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </AmButton>
            <span className="container-title">{zoomed.label.toUpperCase()}</span>
            <AmButton
              className={`cal-nav-arrow${hasNext ? "" : " cal-nav-arrow-disabled"}`}
              onClick={goNext}
              disabled={!hasNext}
              title="Next month"
              aria-label="Next month"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </AmButton>
          </div>
          <div ref={toolbarEndRef} className="cal-toolbar-end">
            <AmButton className="cal-nav-arrow cal-mobile-next" onClick={goNext} disabled={!hasNext}
              title="Next month" aria-label="Next month">
              <ChevronRight size={16} aria-hidden="true" />
            </AmButton>
            {editing && (
              <>
                <Select<number>
                  className="cal-add-day am-select-bare"
                  aria-label="Day for Add Event"
                  title="Choose the day for Add Event"
                  value={addEventDay}
                  options={monthDays.map((day) => ({ value: day, label: String(day) }))}
                  onChange={setAddDay}
                  popupMatchSelectWidth={false}
                />
                <AmButton
                  className="am-btn cal-add-event"
                  onClick={() => { if (addEventDay) openForm(addEventDay, null); }}
                >
                  Add event
                </AmButton>
              </>
            )}
            <ExportButton className="chart-export-btn" title="Export 4K PNG" aria-label="Export calendar as 4K PNG"
              disabled={exporting} aria-busy={exporting}
              onClick={async () => {
                const source = gridRef.current?.closest<HTMLElement>(".cal-zoom-wrap");
                if (!source || exporting) return;
                setExporting(true);
                showAppToast("Preparing calendar image preview…");
                try { await exportCalendar4K(zoomed, source, data.edition); }
                catch (error) { console.error("Calendar export failed:", error); showAppToast("Calendar export failed", "error"); }
                finally { setExporting(false); }
              }} />
          </div>
        </PageToolbar>
        {spotlightImage && (
          <AmModal
            zIndex={SPOTLIGHT_Z}
            onCancel={() => setSpotlightImage(null)}
            classNames={{ mask: "cal-spotlight-backdrop", wrapper: "cal-spotlight-wrap" }}
            aria-label={spotlightImage.alt || "Image"}
          >
            <AmButton
              className="cal-spotlight-close"
              onClick={() => setSpotlightImage(null)}
              aria-label="Close"
            >
              ×
            </AmButton>
            <img
              className="cal-spotlight-img"
              src={spotlightImage.src}
              alt={spotlightImage.alt}
            />
          </AmModal>
        )}
        {listCell && listCell.events.length > 0 && (
          <CalendarDayListModal
            cell={listCell}
            dateKey={`${zoomed.year}-${String(zoomed.month + 1).padStart(2, "0")}-${String(listCell.day).padStart(2, "0")}`}
            onClose={() => setListDay(null)}
            imageUrl={data.timelineImageUrl}
            editing={editing && {
              onEdit: (event) => openForm(listCell.day, event.id),
              deleteEvent: editing.deleteEvent,
              onDeleted: (id) => setEvents((prev) => prev.filter((entry) => entry.id !== id)),
            }}
          />
        )}
        {editing && form && formCell && (
          <editing.DayModal
            cell={formCell}
            dateKey={`${zoomed.year}-${String(zoomed.month + 1).padStart(2, "0")}-${String(formCell.day).padStart(2, "0")}`}
            cellSize={cellSize}
            initialEditingId={form.editingId}
            onClose={() => setForm(null)}
            onCreated={(rec) => setEvents((prev) => [...prev, rec])}
            onUpdated={(rec) => setEvents((prev) => prev.map((e) => (e.id === rec.id ? rec : e)))}
            onDeleted={(id) => setEvents((prev) => prev.filter((e) => e.id !== id))}
          />
        )}
        <div className="calendar-page">
        <div className="container calendar-container calendar-responsive">
          <div className="cal-zoom-wrap cal-mobile-agenda">
            <div className="cal-zoom-day-headers">
              {DAY_HEADERS.map((dh, i) => (
                <div
                  key={dh}
                  className={`cal-zoom-day-header${i === 0 || i === 6 ? " cal-zoom-weekend-header" : ""}`}
                  data-short={dh.slice(0, 3)}
                  aria-label={dh}
                >
                  <span className="cal-weekday-full">{dh}</span><span className="cal-weekday-short" aria-hidden="true">{dh.slice(0, 3)}</span>
                </div>
              ))}
            </div>

            <div
              ref={gridRef}
              className="cal-zoom-grid"
              style={{ "--cal-rows": rows, "--cal-weekday-rows": gridRows(zoomed, true) } as CSSProperties}
            >
              {zoomed.days.map((cell, i) => {
                if (cell === null) {
                  return <div key={`blank-${i}`} className="cal-zoom-cell cal-zoom-blank" />;
                }
                return (
                  <ZoomDayCell
                    key={cell.day}
                    cell={cell}
                    events={cell.events.map((ev) => ({ ...ev, ...cellImages(ev, data.timelineImageUrl) }))}
                    onClick={calendarDayAction(Boolean(editing), cell.events.length) ? () => openDay(cell) : undefined}
                    onImageClick={editing || cell.events.some((event) => event.details?.trim())
                      ? undefined
                      : (src, alt) => setSpotlightImage({ src, alt })}
                  />
                );
              })}
            </div>
          </div>
        </div>
        </div>
      </>
    );
  }

  // ─── Grid overview ───
  return renderCalendarMonthOverview({
    overviewToolbar, events, activeMonths, months, setSelectedMonth,
  });
}
