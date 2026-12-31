// Timeline dates are stored as PocketBase datetimes but READ by Calendar via
// `date.substring(0, 10)` — the raw UTC date portion, never parsed into a Date.
// So the time a user types is stored as the literal clock time on the day they
// picked, stamped Z. That keeps the grid's bucketing correct at every hour.
// Noon is the blank default: maximally far from both UTC midnight boundaries.

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function timelineDateString(dateKey: string, time?: string): string {
  const trimmed = (time ?? "").trim();
  const hhmm = HHMM.test(trimmed) ? trimmed : "12:00";
  return `${dateKey} ${hhmm}:00.000Z`;
}

/** Inverse of timelineDateString. Noon reads back as "unset". */
export function timelineTimeValue(stored: string): string {
  const m = /^\d{4}-\d{2}-\d{2}[ T]([01]\d|2[0-3]):([0-5]\d)/.exec(stored);
  if (!m) return "";
  const hhmm = `${m[1]}:${m[2]}`;
  return hhmm === "12:00" ? "" : hhmm;
}

export function timelineDateKey(stored: string): string {
  return stored.substring(0, 10);
}

/** Fit within `max` on the long edge, preserving aspect. Never upscales. */
export function scaledDimensions(width: number, height: number, max = 1400) {
  const longEdge = Math.max(width, height);
  if (longEdge <= max) return { width, height };
  const scale = max / longEdge;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
