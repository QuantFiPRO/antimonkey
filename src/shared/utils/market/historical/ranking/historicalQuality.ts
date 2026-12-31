import { type DailyBar, mergeDailyBars } from "../series/historicalSeries";

/**
 * Multi-day US equity market closures inside this dataset's span. Without these a
 * completeness check reports the 9/11 shutdown as missing data.
 */
export const KNOWN_MARKET_CLOSURES: { start: string; end: string; reason: string }[] = [
  { start: "2001-09-11", end: "2001-09-14", reason: "September 11 attacks" },
  // New Year's Day fell on the Monday; the NYSE then closed Tuesday as well for
  // the national day of mourning after President Ford's death.
  { start: "2007-01-01", end: "2007-01-02", reason: "New Year's Day + Ford day of mourning" },
  { start: "2012-10-29", end: "2012-10-30", reason: "Hurricane Sandy" },
];

export interface DataGap {
  start: string;
  end: string;
  weekdays: number;
  knownClosure: string | null;
}

export interface DataQuality {
  firstDate: string;
  lastDate: string;
  sessionCount: number;
  /** Completed sessions the stored series is behind, weekends excluded. */
  tradingDaysBehind: number;
  isStale: boolean;
  gaps: DataGap[];
  suspectSplitDates: string[];
}

function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

function parseUTC(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function closureFor(start: string, end: string): string | null {
  const hit = KNOWN_MARKET_CLOSURES.find((c) => start >= c.start && end <= c.end);
  return hit ? hit.reason : null;
}

/**
 * The most recent session that should already have a final bar.
 *
 * Before the 16:00 ET close, today's session is still running, so the newest
 * *completed* session is the previous weekday — otherwise a mid-session check
 * would always report the series as a day stale.
 */
export function expectedLatestSession(now: Date): string {
  const etNow = new Date(
    now.toLocaleString("en-US", { timeZone: "America/New_York" })
  );
  const cursor = new Date(
    Date.UTC(etNow.getFullYear(), etNow.getMonth(), etNow.getDate())
  );
  const closed = etNow.getHours() >= 16;
  if (!closed || isWeekend(cursor)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (isWeekend(cursor)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  return cursor.toISOString().slice(0, 10);
}

function weekdaysBetween(fromExclusive: string, toInclusive: string): number {
  if (fromExclusive >= toInclusive) return 0;
  const cursor = parseUTC(fromExclusive);
  const end = parseUTC(toInclusive);
  let count = 0;
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  while (cursor <= end) {
    if (!isWeekend(cursor)) count++;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

/**
 * Completeness and freshness report for a stored daily series.
 *
 * `minGapWeekdays` of 2 keeps single-day exchange holidays (Thanksgiving, July 4th)
 * out of the gap list while still catching a real ingest outage.
 */
export function assessDataQuality(
  bars: DailyBar[],
  now: Date,
  options: { minGapWeekdays?: number; suspectSplitDates?: string[] } = {}
): DataQuality {
  const minGap = options.minGapWeekdays ?? 2;
  const ordered = mergeDailyBars(bars);
  if (ordered.length === 0) {
    return {
      firstDate: "",
      lastDate: "",
      sessionCount: 0,
      tradingDaysBehind: 0,
      isStale: true,
      gaps: [],
      suspectSplitDates: options.suspectSplitDates ?? [],
    };
  }

  const firstDate = ordered[0].date;
  const lastDate = ordered[ordered.length - 1].date;
  const present = new Set(ordered.map((b) => b.date));

  const gaps: DataGap[] = [];
  let runStart: string | null = null;
  let runEnd: string | null = null;
  let runLength = 0;

  const cursor = parseUTC(firstDate);
  const end = parseUTC(lastDate);
  while (cursor <= end) {
    const iso = cursor.toISOString().slice(0, 10);
    if (!isWeekend(cursor) && !present.has(iso)) {
      if (runStart === null) runStart = iso;
      runEnd = iso;
      runLength++;
    } else if (runStart !== null && runEnd !== null) {
      if (runLength >= minGap) {
        gaps.push({
          start: runStart,
          end: runEnd,
          weekdays: runLength,
          knownClosure: closureFor(runStart, runEnd),
        });
      }
      runStart = null;
      runEnd = null;
      runLength = 0;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  if (runStart !== null && runEnd !== null && runLength >= minGap) {
    gaps.push({
      start: runStart,
      end: runEnd,
      weekdays: runLength,
      knownClosure: closureFor(runStart, runEnd),
    });
  }

  const expected = expectedLatestSession(now);
  const tradingDaysBehind = weekdaysBetween(lastDate, expected);

  return {
    firstDate,
    lastDate,
    sessionCount: ordered.length,
    tradingDaysBehind,
    // One weekday behind is usually an exchange holiday, not an outage.
    isStale: tradingDaysBehind >= 2,
    gaps,
    suspectSplitDates: options.suspectSplitDates ?? [],
  };
}
