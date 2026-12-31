import { assertTimelineWhen,type TimelineWhen } from "../../../../data/editorial/timeline/timelineEvents";
import type { NormalizedTimelineTime,TemporalEvent } from "./layout/timelineLayout";

const DAY_MS = 86_400_000;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function dateKey(year: number, month: number, day: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

function utcTime(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function addDays(key: string, days: number): string {
  const date = new Date(utcTime(key) + days * DAY_MS);
  return dateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

function displayDay(key: string): string {
  return `${MONTHS[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`;
}

/** Whole days from `a` to `b`, both YYYY-MM-DD, free of time zones. */
export function daysBetween(a: string, b: string): number {
  return Math.round((utcTime(b) - utcTime(a)) / DAY_MS);
}

function midpoint(start: string, end: string): string {
  return addDays(start, Math.round(daysBetween(start, end) / 2));
}

export function normalizeTimelineTime(when: TimelineWhen): NormalizedTimelineTime {
  assertTimelineWhen(when);

  switch (when.kind) {
    case "day": {
      const year = Number(when.date.slice(0, 4));
      return {
        start: when.date,
        end: when.date,
        anchor: when.date,
        display: displayDay(when.date),
        year,
      };
    }
    case "range": {
      const anchor = midpoint(when.start, when.end);
      const sameMonth = when.start.slice(0, 7) === when.end.slice(0, 7);
      return {
        start: when.start,
        end: when.end,
        anchor,
        display: sameMonth
          ? `${displayDay(when.start)}–${Number(when.end.slice(8, 10))}`
          : `${displayDay(when.start)}–${displayDay(when.end)}`,
        year: Number(anchor.slice(0, 4)),
      };
    }
    case "month": {
      const year = Number(when.month.slice(0, 4));
      const month = Number(when.month.slice(5, 7));
      const start = `${when.month}-01`;
      const finalDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const end = dateKey(year, month, finalDay);
      return {
        start,
        end,
        anchor: midpoint(start, end),
        display: `${MONTHS[month - 1]} ${year}`,
        year,
      };
    }
    case "year": {
      const start = `${when.year}-01-01`;
      const end = `${when.year}-12-31`;
      return {
        start,
        end,
        anchor: midpoint(start, end),
        display: String(when.year),
        year: when.year,
      };
    }
    case "year-end":
      return {
        start: `${when.year}-12-01`,
        end: `${when.year}-12-31`,
        anchor: `${when.year}-12-31`,
        display: `END ${when.year}`,
        year: when.year,
      };
  }
}

export function eventAnchor(event: TemporalEvent): string {
  return normalizeTimelineTime(event.when).anchor;
}

export function eventDisplay(event: TemporalEvent): string {
  return normalizeTimelineTime(event.when).display;
}

export function eventDisplayYear(event: TemporalEvent): number | null {
  switch (event.when.kind) {
    case "day":
      return Number(event.when.date.slice(0, 4));
    case "range":
      return Number(event.when.start.slice(0, 4));
    case "month":
    case "year":
    case "year-end":
      return null;
  }
}
