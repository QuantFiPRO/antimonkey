import { etDayKey } from "../../../../market/sessions/prices/history/closeOnDate";

const DAY_MS = 86_400_000;
const displayDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
});

function dayOrdinal(key: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const timestamp = Date.parse(`${key}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== key) return null;
  return timestamp / DAY_MS;
}

/** Recorded timestamps and today's date use the same ET calendar as stock
 * closes. Bare dates retain their literal day; DST never changes the count. */
export function transcriptDaysAgo(recordedDate: string, currentDay: string): number | null {
  const recorded = dayOrdinal(etDayKey(recordedDate));
  const today = dayOrdinal(currentDay);
  return recorded === null || today === null ? null : today - recorded;
}

export function transcriptDateLabel(recordedDate: string): string {
  const ordinal = dayOrdinal(etDayKey(recordedDate));
  return ordinal === null ? "" : displayDate.format(new Date(ordinal * DAY_MS));
}

/** "11/12/26": the same ET day, narrow enough to leave a phone's title one line. */
export function transcriptShortDateLabel(recordedDate: string): string {
  const key = etDayKey(recordedDate);
  return dayOrdinal(key) === null ? "" : `${key.slice(5, 7)}/${key.slice(8, 10)}/${key.slice(2, 4)}`;
}

export function currentTranscriptDay(now = new Date()): string {
  return etDayKey(now.toISOString());
}
