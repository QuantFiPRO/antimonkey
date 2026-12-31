import { POINTS, type AntimonyPoint, type AntimonySeriesId } from "./antimonyData";

/**
 * Table columns derived from the bundled observations only: nothing here is
 * fetched, and nothing is interpolated. Where a series has no earlier
 * observation, a comparison falls back to another series over the earlier
 * period, and says which.
 */

const key = (series: string, date: string) => `${series}|${date}`;
const PRICED = POINTS.filter((point) => !point.thin);
const BY_KEY = new Map(PRICED.map((point) => [key(point.series, point.date), point.usdPerT]));
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const pad = (year: number | string, month: number) => `${year}-${String(month).padStart(2, "0")}`;
const isYear = (date: string) => /^\d{4}$/.test(date);
const quarterMatch = (date: string) => /^(\d{4})-Q([1-4])$/.exec(date);

/** The calendar months a published date covers. */
function monthsOf(date: string): string[] {
  const year = date.slice(0, 4);
  if (isYear(date)) return Array.from({ length: 12 }, (_, index) => pad(year, index + 1));
  const quarter = quarterMatch(date);
  if (quarter) return [1, 2, 3].map((offset) => pad(year, (Number(quarter[2]) - 1) * 3 + offset));
  return [date.slice(0, 7)];
}

/** One series' value over a period, or null when it does not cover enough of it. */
function seriesOver(series: AntimonySeriesId, date: string): number | null {
  const year = date.slice(0, 4);
  if (series === "ds140" || series === "mcs") return BY_KEY.get(key(series, year)) ?? null;
  if (series === "quarterly") {
    const quarter = quarterMatch(date);
    const quarters = isYear(date) ? [1, 2, 3, 4] : [quarter ? Number(quarter[2]) : Math.ceil(Number(date.slice(5, 7)) / 3)];
    const values = quarters.map((q) => BY_KEY.get(key(series, `${year}-Q${q}`))).filter((value): value is number => value !== undefined);
    return values.length >= (quarters.length === 4 ? 2 : 1) ? mean(values) : null;
  }
  if (series === "census" || series === "dealer") {
    const months = monthsOf(date);
    const values = months.map((month) => BY_KEY.get(key(series, month))).filter((value): value is number => value !== undefined);
    return values.length >= (months.length === 12 ? 6 : months.length === 3 ? 2 : 1) ? mean(values) : null;
  }
  if (!isYear(date) && !quarterMatch(date)) {
    const values = PRICED.filter((point) => point.series === "market" && point.date.startsWith(date.slice(0, 7))).map((point) => point.usdPerT);
    return values.length ? mean(values) : null;
  }
  return null;
}

/** Fallback order: the import price, the dealer price, the USGS annual average and unit value, the 1929–46 quote, a market price that month. */
const ORDER: AntimonySeriesId[] = ["census", "quarterly", "mcs", "ds140", "dealer", "market"];

export interface Comparison {
  /** Fractional change from the earlier value. */
  change: number;
  /** The series the earlier value came from, and its period. */
  series: AntimonySeriesId;
  date: string;
}

/** The period a series' value actually covers, at that series' own precision. */
function periodOf(series: AntimonySeriesId, date: string): string {
  const year = date.slice(0, 4);
  if (series === "ds140" || series === "mcs" || isYear(date)) return year;
  if (series === "quarterly") return quarterMatch(date) ? date : `${year}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
  return date;
}

function compare(point: AntimonyPoint, date: string): Comparison | null {
  for (const series of [point.series, ...ORDER.filter((id) => id !== point.series)]) {
    const earlier = seriesOver(series, date);
    if (earlier !== null) return { change: point.usdPerT / earlier - 1, series, date: periodOf(series, date) };
  }
  return null;
}

/** The period just before a date, at its precision; a single day steps back a month. */
export function previousPeriod(date: string): string {
  const year = Number(date.slice(0, 4));
  if (isYear(date)) return String(year - 1);
  const quarter = quarterMatch(date);
  if (quarter) return Number(quarter[2]) === 1 ? `${year - 1}-Q4` : `${year}-Q${Number(quarter[2]) - 1}`;
  const month = Number(date.slice(5, 7));
  return month === 1 ? pad(year - 1, 12) : pad(year, month - 1);
}

/** The same period a year earlier; a single day compares with its month a year earlier. */
export function yearEarlier(date: string): string {
  const year = Number(date.slice(0, 4)) - 1;
  if (isYear(date)) return String(year);
  if (quarterMatch(date)) return `${year}${date.slice(4)}`;
  return `${year}${date.slice(4, 7)}`;
}

const PREVIOUS_IN_SERIES = new Map<string, AntimonyPoint>();
{
  const last = new Map<AntimonySeriesId, AntimonyPoint>();
  for (const point of POINTS) {
    const before = last.get(point.series);
    if (before) PREVIOUS_IN_SERIES.set(key(point.series, point.date), before);
    if (!point.thin) last.set(point.series, point);
  }
}

/** Change from the series' previous observation, or from another series over the period before. */
export function change(point: AntimonyPoint): Comparison | null {
  const before = PREVIOUS_IN_SERIES.get(key(point.series, point.date));
  if (before) return { change: point.usdPerT / before.usdPerT - 1, series: point.series, date: before.date };
  return compare(point, previousPeriod(point.date));
}

/** Change from the same period a year earlier: same series first, then another. */
export function yearOverYear(point: AntimonyPoint): Comparison | null {
  return compare(point, yearEarlier(point.date));
}

const RUNNING_HIGH = new Map<string, number>();
{
  const high = new Map<AntimonySeriesId, number>();
  for (const point of POINTS) {
    const peak = Math.max(high.get(point.series) ?? 0, point.thin ? 0 : point.usdPerT);
    RUNNING_HIGH.set(key(point.series, point.date), peak || point.usdPerT);
    if (!point.thin) high.set(point.series, peak);
  }
}

/** How far the price sits below its series' highest price so far: 0 at a new high. */
export function offHigh(point: AntimonyPoint): number {
  return point.usdPerT / (RUNNING_HIGH.get(key(point.series, point.date)) ?? point.usdPerT) - 1;
}

/** `+12.3%` / `−4.0%`. */
export function formatPercent(value: number): string {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value * 100).toFixed(1)}%`;
}

export const tone = (value: number | null | undefined) => (value === null || value === undefined ? "" : value >= 0 ? "up" : "down");
