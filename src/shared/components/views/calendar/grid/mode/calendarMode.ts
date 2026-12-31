import type { TwitterAccount } from "../../../../../../desktop/api/twitter/twitter";

export const CALENDAR_MODES = ["events", "USAC_Bull", "NYSE_UAMY"] as const;

export type CalendarMode = (typeof CALENDAR_MODES)[number];

export function calendarModeFromStorage(value: string | null): CalendarMode {
  return CALENDAR_MODES.includes(value as CalendarMode) ? value as CalendarMode : "events";
}

export function twitterAccountForCalendarMode(mode: CalendarMode): TwitterAccount | null {
  return mode === "events" ? null : mode;
}
