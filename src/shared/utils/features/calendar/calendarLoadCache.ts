import type { DailyPrice, TimelineRecord } from "../../../support/model/types";

/**
 * The desktop calendar's last good load, kept on this machine so the page can
 * draw at once while PocketBase and InfluxDB answer, which can take many
 * seconds when the server is busy. The fresh load always replaces it.
 */
const KEY = "antimonkey.calendar.lastLoad.v1";

export interface CalendarLoad {
  events: TimelineRecord[];
  prices: DailyPrice[];
}

export function readCalendarLoad(): CalendarLoad | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return null;
    const load = JSON.parse(raw) as Partial<CalendarLoad>;
    return Array.isArray(load.events) && Array.isArray(load.prices) && load.events.length > 0
      ? { events: load.events, prices: load.prices }
      : null;
  } catch {
    return null;
  }
}

export function writeCalendarLoad(load: CalendarLoad): void {
  // An empty answer (signed out, server error) never replaces a good copy.
  if (load.events.length === 0) return;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(load));
  } catch {
    // Expected fallback: with storage blocked or full, the page just waits for the server next time.
  }
}
