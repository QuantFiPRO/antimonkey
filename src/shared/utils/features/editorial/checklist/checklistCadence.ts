import type { ChecklistCadence,ChecklistItemDef } from "../../../../support/model/types";

export const CADENCES: ChecklistCadence[] = [
  "daily",
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "yearly",
];

/** Short badge shown next to a recurring item in the rail. */
export const CADENCE_BADGE: Record<ChecklistCadence, string> = {
  daily: "",
  weekly: "WK",
  biweekly: "2WK",
  monthly: "MO",
  quarterly: "QTR",
  yearly: "YR",
};

export const CADENCE_LABEL: Record<ChecklistCadence, string> = {
  daily: "Daily",
  weekly: "Weekly",
  biweekly: "Biweekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

// ─── Calendar helpers ────────────────────────────────────────────────────────

/** Whole days since the Unix epoch for a local calendar date (TZ-stable). */
export function dayNumber(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
}

/** Monday 1970-01-05, so week 0 starts on a Monday. */
const EPOCH_MONDAY = Math.floor(Date.UTC(1970, 0, 5) / 86_400_000);

/** Index of the Monday-start week containing `d`. */
function weekIndex(d: Date): number {
  return Math.floor((dayNumber(d) - EPOCH_MONDAY) / 7);
}

/** ISO-8601 week-numbering year and week for a local date. */
export function isoWeek(d: Date): { year: number; week: number } {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const mondayBased = (t.getDay() + 6) % 7;
  // Step to the Thursday of this week — that is what names the ISO year.
  t.setDate(t.getDate() - mondayBased + 3);
  const year = t.getFullYear();
  const jan4 = new Date(year, 0, 4);
  const jan4MondayBased = (jan4.getDay() + 6) % 7;
  const week1Monday = new Date(year, 0, 4 - jan4MondayBased);
  const week = Math.round((t.getTime() - week1Monday.getTime()) / (7 * 86_400_000)) + 1;
  return { year, week };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate();
}

/** The day an anchored monthly-ish item lands on, clamped into a short month. */
function clampDayOfMonth(year: number, month0: number, dayOfMonth: number): number {
  return Math.min(Math.max(1, dayOfMonth), daysInMonth(year, month0));
}

// ─── Period keys ─────────────────────────────────────────────────────────────

/**
 * The bucket an item's completion is stored under. Checking a monthly item on
 * the 3rd writes `m:2026-09`, so it reads back as done for the rest of
 * September and comes back by itself in October.
 */
export function periodKeyFor(cadence: ChecklistCadence, d: Date): string {
  switch (cadence) {
    case "daily":
      return `d:${dateKey(d)}`;
    case "weekly": {
      const { year, week } = isoWeek(d);
      return `w:${year}-W${pad2(week)}`;
    }
    case "biweekly":
      return `b:${Math.floor(weekIndex(d) / 2)}`;
    case "monthly":
      return `m:${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    case "quarterly":
      return `q:${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
    case "yearly":
      return `y:${d.getFullYear()}`;
  }
}

// ─── Due dates ───────────────────────────────────────────────────────────────

/**
 * Whether an item should appear on a given day.
 *
 * A `floating` item is due every day of its period — that is the "at some point
 * this month I need to do x" case; the rail dims it once it is checked rather
 * than hiding it. An `anchored` item only surfaces on the days it is pinned to.
 */
export function isDueOn(def: ChecklistItemDef, d: Date): boolean {
  const r = def.recurrence;
  if (r.cadence === "daily") return true;
  if (r.mode === "floating") return true;

  switch (r.cadence) {
    case "weekly":
      return (r.weekdays ?? []).includes(d.getDay());
    case "biweekly": {
      if (r.weekday === undefined || r.weekday !== d.getDay()) return false;
      const anchor = r.anchorDate ? new Date(`${r.anchorDate}T00:00:00`) : null;
      if (!anchor || Number.isNaN(anchor.getTime())) return true;
      // Same parity of Monday-start week as the fortnight the anchor sits in.
      return (((weekIndex(d) - weekIndex(anchor)) % 2) + 2) % 2 === 0;
    }
    case "monthly":
      return d.getDate() === clampDayOfMonth(d.getFullYear(), d.getMonth(), r.dayOfMonth ?? 1);
    case "quarterly": {
      const posInQuarter = (d.getMonth() % 3) + 1;
      if (posInQuarter !== (r.monthOfQuarter ?? 1)) return false;
      return d.getDate() === clampDayOfMonth(d.getFullYear(), d.getMonth(), r.dayOfMonth ?? 1);
    }
    case "yearly": {
      if (d.getMonth() + 1 !== (r.month ?? 1)) return false;
      return d.getDate() === clampDayOfMonth(d.getFullYear(), d.getMonth(), r.dayOfMonth ?? 1);
    }
    default:
      return true;
  }
}
