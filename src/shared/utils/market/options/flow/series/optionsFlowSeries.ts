import type { OptionPrint } from "../../../../../../desktop/api/markets/options/optionsTape";
import { type FlowTotals,summarizeFlow } from "./optionsFlowTotals";

/** Size tiers for the tape. Fixed dollars, so "big" does not drift by session. */
export const BLOCK_PREMIUM_USD = 10_000;
export const BLOCK_SIZE = 250;
export const LARGE_PREMIUM_USD = 2_500;
export const LARGE_SIZE = 100;

export type PrintWeight = "block" | "large" | "ordinary";

export function printWeight(print: OptionPrint): PrintWeight {
  if (print.premium >= BLOCK_PREMIUM_USD || print.size >= BLOCK_SIZE) return "block";
  if (print.premium >= LARGE_PREMIUM_USD || print.size >= LARGE_SIZE) return "large";
  return "ordinary";
}

export interface FlowBucket {
  /** Bucket start, ms since epoch. */
  start: number;
  end: number;
  totals: FlowTotals;
  /** Block-sized prints inside the bucket, largest premium first. */
  notable: OptionPrint[];
}

export interface FlowSeries {
  buckets: FlowBucket[];
  totals: FlowTotals;
  /** Running sum of net directional premium at the end of each bucket. */
  cumulative: number[];
  /** Largest |net premium| in any one bucket, for scaling the pane. */
  peakNetPremium: number;
}

export interface FlowSeriesOptions {
  maxAgeMs: number;
  bucketMs: number;
  /** Optional clamp; defaults to the span the prints themselves cover. */
  from?: number;
  to?: number;
}

const printTime = (print: OptionPrint): number => new Date(print.time).getTime();

/**
 * Bucket prints onto a fixed grid.
 *
 * Empty buckets inside the span are kept so the pane shows real gaps in the
 * tape rather than closing them up and implying continuous activity.
 */
export function buildFlowSeries(prints: OptionPrint[], options: FlowSeriesOptions): FlowSeries {
  const { maxAgeMs, bucketMs } = options;
  const usable = prints.filter((print) => Number.isFinite(printTime(print)));

  if (bucketMs <= 0 || usable.length === 0) {
    return {
      buckets: [],
      totals: summarizeFlow(usable, maxAgeMs),
      cumulative: [],
      peakNetPremium: 0,
    };
  }

  const times = usable.map(printTime);
  const from = options.from ?? Math.min(...times);
  const to = options.to ?? Math.max(...times);
  const firstStart = Math.floor(from / bucketMs) * bucketMs;
  const lastStart = Math.floor(to / bucketMs) * bucketMs;

  // Prints outside an explicitly requested span are dropped from the buckets,
  // so they are dropped from the headline totals too — a pane whose summary
  // counted prints its bars do not draw would be quietly unfalsifiable.
  const included: OptionPrint[] = [];
  const grouped = new Map<number, OptionPrint[]>();
  for (const print of usable) {
    const time = printTime(print);
    if (time < firstStart || time >= lastStart + bucketMs) continue;
    included.push(print);
    const start = Math.floor(time / bucketMs) * bucketMs;
    const list = grouped.get(start);
    if (list) list.push(print);
    else grouped.set(start, [print]);
  }

  const buckets: FlowBucket[] = [];
  const cumulative: number[] = [];
  let running = 0;
  let peakNetPremium = 0;

  for (let start = firstStart; start <= lastStart; start += bucketMs) {
    const inBucket = grouped.get(start) ?? [];
    const totals = summarizeFlow(inBucket, maxAgeMs);
    running += totals.netPremium;
    peakNetPremium = Math.max(peakNetPremium, Math.abs(totals.netPremium));
    buckets.push({
      start,
      end: start + bucketMs,
      totals,
      notable: inBucket
        .filter((print) => printWeight(print) === "block")
        .sort((a, b) => b.premium - a.premium),
    });
    cumulative.push(running);
  }

  return { buckets, totals: summarizeFlow(included, maxAgeMs), cumulative, peakNetPremium };
}

/**
 * One summary per ET trading session, keyed `YYYY-MM-DD`, oldest first.
 *
 * This is the session-level history: the same classification as every other
 * read, grouped by the New York date a print belongs to (a 19:30 ET print is
 * still that day's, whatever the UTC date says). A tape read newest-first
 * under a row limit can stop part-way through its oldest session, so when the
 * read was `truncated` that session is dropped rather than reported short.
 */
export function summarizeFlowBySession(
  prints: OptionPrint[],
  maxAgeMs: number,
  options: { truncated?: boolean } = {},
): Map<string, FlowTotals> {
  const bySession = new Map<string, OptionPrint[]>();
  for (const print of prints) {
    const time = printTime(print);
    if (!Number.isFinite(time)) continue;
    const key = etDateKey(time);
    const list = bySession.get(key);
    if (list) list.push(print);
    else bySession.set(key, [print]);
  }
  const keys = [...bySession.keys()].sort();
  if (options.truncated) keys.shift();
  return new Map(keys.map((key) => [key, summarizeFlow(bySession.get(key) ?? [], maxAgeMs)]));
}

/** Stable identity for a print, used to de-duplicate across polling rounds. */
export function printKey(print: OptionPrint): string {
  return `${print.time}|${print.contract}|${print.price}|${print.size}`;
}

// Built once: constructing an Intl formatter costs far more than formatting
// with one, and every daily bar passes through here when snapshots merge.
const ET_WALL_CLOCK = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour12: false,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** One span per calendar date asked about — a few thousand dates at most. */
const SESSION_SPANS = new Map<string, Readonly<{ open: number; close: number }>>();

/** How far New York sits from UTC at a given instant, in ms (negative). */
function etOffsetMs(utcMs: number): number {
  const parts = ET_WALL_CLOCK.formatToParts(new Date(utcMs));
  const field = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(
    field("year"),
    field("month") - 1,
    field("day"),
    field("hour") % 24,
    field("minute"),
    field("second"),
  );
  return asUtc - utcMs;
}

/**
 * The regular session span for an ET calendar date, in epoch ms.
 *
 * Derived rather than hard-coded because the tape's UTC window shifts by an
 * hour across the DST boundary, and a pane that assumed 13:30Z would silently
 * mis-frame every winter session.
 */
export function etSessionSpan(dateKey: string): { open: number; close: number } {
  const cached = SESSION_SPANS.get(dateKey);
  if (cached) return cached;
  const wallClockToUtc = (hour: number, minute: number): number => {
    const naive = Date.parse(`${dateKey}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`);
    return naive - etOffsetMs(naive);
  };
  const span = Object.freeze({ open: wallClockToUtc(9, 30), close: wallClockToUtc(16, 0) });
  SESSION_SPANS.set(dateKey, span);
  return span;
}

const ET_DATE_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The ET calendar date at an instant, as a YYYY-MM-DD key. */
export function etDateKey(utcMs: number): string {
  return ET_DATE_KEY.format(new Date(utcMs));
}
