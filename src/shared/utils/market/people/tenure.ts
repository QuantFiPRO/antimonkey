/**
 * Leadership tenure, read from the free-text `joined` field on `uamy_leadership`.
 *
 * The field is plain text in PocketBase. It has held a quarter ("Q3 2025") or a
 * bare year ("1968"); an exact appointment date ("2025-11-24") is accepted too,
 * so a tenure can count from the day someone actually started. A quarter or year
 * counts from its first day, as it always has.
 *
 * Pure functions only; callers that need "now" pass it in.
 */

export interface JoinedDate {
  /** Local midnight on the first day of the tenure. */
  date: Date;
  /** True when the text named a day, not just a month, quarter or year. */
  exact: boolean;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A real calendar day, or null for things like Feb 30. */
function calendarDay(year: number, monthIndex: number, day: number): Date | null {
  const date = new Date(year, monthIndex, day);
  return date.getFullYear() === year && date.getMonth() === monthIndex && date.getDate() === day
    ? date
    : null;
}

function monthIndexOf(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase());
}

function exact(date: Date | null): JoinedDate | null {
  return date ? { date, exact: true } : null;
}

/**
 * Parse a `joined` value. Accepts, in order:
 * `2025-11-24`, `11/24/2025`, `Nov 24, 2025` / `November 24 2025`,
 * `Nov 2025`, `Q4 2025`, and a bare year `2025`.
 */
export function parseJoined(joined: string | null | undefined): JoinedDate | null {
  const text = (joined ?? "").trim();
  if (!text) return null;

  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return exact(calendarDay(+m[1], +m[2] - 1, +m[3]));

  m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return exact(calendarDay(+m[3], +m[1] - 1, +m[2]));

  m = text.match(/^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const month = monthIndexOf(m[1]);
    return month >= 0 ? exact(calendarDay(+m[3], month, +m[2])) : null;
  }

  m = text.match(/^([A-Za-z]{3,})\.?\s+(\d{4})$/);
  if (m) {
    const month = monthIndexOf(m[1]);
    return month >= 0 ? { date: new Date(+m[2], month, 1), exact: false } : null;
  }

  m = text.match(/Q([1-4])\s*(\d{4})/i);
  if (m) return { date: new Date(+m[2], (+m[1] - 1) * 3, 1), exact: false };

  const year = parseInt(text, 10);
  return year > 0 ? { date: new Date(year, 0, 1), exact: false } : null;
}

/**
 * Whole calendar months from `start` to `now` — a month counts once its day
 * of the month comes round. Negative when `start` is in the future.
 */
export function monthsBetween(start: Date, now: Date): number {
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  return months;
}

/**
 * The tenure pill: whole years from a year on ("3Y"), whole months under a
 * year ("9M"), and "<1M" for the first month (or a start still to come).
 */
export function tenureLabel(months: number): string {
  if (months < 1) return "<1M";
  if (months < 12) return `${months}M`;
  return `${Math.floor(months / 12)}Y`;
}

/**
 * The Joined column text. An exact date shows as `YYYY-MM-DD` however it was
 * typed, so the column keeps one width; anything else shows as stored.
 */
export function joinedDisplay(joined: string | null | undefined): string {
  const parsed = parseJoined(joined);
  if (!parsed?.exact) return (joined ?? "").trim();
  const d = parsed.date;
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}
