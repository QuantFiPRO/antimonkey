import type { TimelineRecord } from "../../../shared/support/model/types";

/** Only published calendar events can supply a public earnings date. */
export function publicEarnings(events: readonly Pick<TimelineRecord, "event" | "type" | "date">[], now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let next: string | undefined;
  for (const event of events) {
    if (!/earnings/i.test(event.type) && !/\bearnings\b/i.test(event.event)) continue;
    const key = event.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Number.isFinite(Date.parse(key))
      || new Date(key).toISOString().slice(0, 10) !== key || Date.parse(key) < today) continue;
    if (next === undefined || key < next) next = key;
  }
  if (!next) return null;
  const days = Math.round((Date.parse(next) - today) / 86_400_000);
  return {
    dte: days ? `${days} DTE` : "TODAY",
    date: new Date(`${next}T12:00:00Z`).toLocaleDateString("en-US", {
      month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    }),
  };
}
