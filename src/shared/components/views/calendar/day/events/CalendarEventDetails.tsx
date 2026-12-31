import type { ReactNode } from "react";
import type { TimelineRecord } from "../../../../../support/model/types";

/** Plain text with source URLs; stored HTML remains text, never executable markup. */
function linkedText(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)]/gi)) {
    const index = match.index ?? 0;
    out.push(text.slice(end, index));
    out.push(<a key={index} href={match[0]} target="_blank" rel="noopener noreferrer">{match[0]}</a>);
    end = index + match[0].length;
  }
  out.push(text.slice(end));
  return out;
}

/** Used by the desktop editor and the public day reader, never by the day cell. */
export function CalendarEventDetails({ event, imageSrc }: {
  event: Pick<TimelineRecord, "event" | "notes" | "details">;
  imageSrc?: string | null;
}) {
  if (!imageSrc && !event.notes && !event.details) return null;
  return (
    <div className="cal-event-body">
      {imageSrc && <img className="cal-event-detail-image" src={imageSrc} alt={event.event} loading="lazy" />}
      {event.notes && <p className="cal-event-body-text cal-event-body-notes">{event.notes}</p>}
      {event.details && <p className="cal-event-body-text cal-event-body-details">{linkedText(event.details)}</p>}
    </div>
  );
}
