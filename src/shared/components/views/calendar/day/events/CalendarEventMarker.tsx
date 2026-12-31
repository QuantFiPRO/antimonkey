import { EVENT_COLORS, getEventType } from "../../grid/shared/calendarShared";

/** Shared by the small month cards, day cells and saved-event readers. */
export function CalendarEventMarker({ type, className = "cal-event-dot" }: { type: string; className?: string }) {
  const kind = getEventType({ type });
  if (kind === "facebook") {
    return <svg className={`${className} cal-facebook-icon`} viewBox="0 0 24 24" role="img" aria-label="Facebook">
      <circle cx="12" cy="12" r="12" fill={EVENT_COLORS.facebook} />
      <path fill="#fff" d="M13.5 20v-7h2.4l.4-2.8h-2.8V8.4c0-.8.2-1.4 1.4-1.4h1.5V4.5c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.1H8V13h2.5v7z" />
    </svg>;
  }
  return <span className={className} style={{ backgroundColor: EVENT_COLORS[kind] }} aria-hidden="true" />;
}
