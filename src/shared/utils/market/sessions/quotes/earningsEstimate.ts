/**
 * When a quote feed has no upcoming earnings date (the company has just
 * reported and the next one is not yet announced), the rail estimates it from
 * the days UAMY has actually reported on. Every anchor below is a dated call
 * in the transcript record:
 *
 *   Q4  Mar 20 2025 (Thu), Mar 19 2026 (Thu)      -> 3rd Thursday of March
 *       (older: Apr 17 2024 and Apr 14 2020, before the NYSE uplisting)
 *   Q1  May 8 2025 (Thu), May 14 2026 (Thu)       -> 2nd Thursday of May
 *   Q2  Aug 12 2025 (Tue), Aug 11 2026 (Tue)      -> 2nd Tuesday of August
 *   Q3  Nov 12 2025 (Wed), Nov 12 2026 (Thu)      -> November 12
 */
type Slot = (year: number) => Date;

/** The nth (1-based) given weekday (0 = Sunday) of a month, at UTC noon. */
function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  const first = new Date(Date.UTC(year, month, 1, 12)).getUTCDay();
  return new Date(Date.UTC(year, month, 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7, 12));
}

const SLOTS: readonly Slot[] = [
  year => nthWeekday(year, 2, 4, 3), // Q4 / full year
  year => nthWeekday(year, 4, 4, 2), // Q1
  year => nthWeekday(year, 7, 2, 2), // Q2
  year => new Date(Date.UTC(year, 10, 12, 12)), // Q3
];

/** The next expected report day on or after `now`, as a calendar day at UTC noon. */
export function estimateNextEarnings(now = Date.now()): Date {
  const today = new Date(now);
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const candidates = [0, 1].flatMap(offset => SLOTS.map(slot => slot(today.getFullYear() + offset)));
  return candidates.filter(day => day.getTime() >= start).sort((a, b) => a.getTime() - b.getTime())[0];
}
