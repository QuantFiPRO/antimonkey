import type { TimelineRecord } from "../../../../../support/model/types";
import { DAY_HEADERS,type MonthData } from "../shared/calendarShared";
import { CalendarEventMarker } from "../../day/events/CalendarEventMarker";

interface RenderCalendarMonthOverviewOptions {
  overviewToolbar: false | "" | 0 | 0n | React.JSX.Element | null | undefined;
  events: TimelineRecord[];
  activeMonths: number;
  months: MonthData[];
  setSelectedMonth: React.Dispatch<React.SetStateAction<string | null>>;
}

export function renderCalendarMonthOverview({
  overviewToolbar, events, activeMonths, months, setSelectedMonth,
}: RenderCalendarMonthOverviewOptions) {
  return (
    <div className="calendar-page">
      {overviewToolbar}
      <div className="container calendar-container calendar-responsive">
        <div className="container-header">
          <span className="container-title">Calendar</span>
          <span className="container-source">{events.length} events across {activeMonths} months</span>
        </div>

        <div className="cal-grid-scroll">
          {months.map((month) => {
            const hasEvents = month.eventCount > 0;
            return (
              <div
                key={month.label}
                className={`cal-month${hasEvents ? "" : " cal-month-empty"}`}
                role="button"
                tabIndex={0}
                aria-label={`Open ${month.label} calendar`}
                onClick={() => setSelectedMonth(month.label)}
                onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedMonth(month.label); } }}
              >
                <div className="cal-month-header">
                  {month.label}
                  {hasEvents && (
                    <span className="cal-month-badge">{month.eventCount}</span>
                  )}
                </div>
                <div className="cal-day-headers">
                  {DAY_HEADERS.map((dh) => (
                    <div key={dh} className="cal-day-header" aria-label={dh}>{dh.slice(0, 3)}</div>
                  ))}
                </div>
                <div className="cal-days">
                  {month.days.map((cell, i) =>
                    cell === null ? (
                      <div key={`blank-${i}`} className="cal-day cal-day-blank" />
                    ) : (
                      <div
                        key={cell.day}
                        className={`cal-day${cell.events.length > 0 ? " cal-day-has-event" : ""}`}
                      >
                        <span className="cal-day-num">{cell.day}</span>
                        {cell.events.length > 0 && (
                          <div className="cal-day-dots">
                            {cell.events.map((e) => (
                              <CalendarEventMarker key={e.id} type={e.type} className="cal-day-dot" />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
