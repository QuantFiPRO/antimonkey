// What the Options Flow page draws, derived from the same classified tape as
// every other flow surface. Nothing here reads a print differently: each
// figure is `summarizeFlow` / `buildFlowSeries` over some slice of the prints,
// so a contract's row, a bucket's bars and the session headline always add up
// to one another. Pure and deterministic, like `optionsFlow.ts` beside it.
import type { OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";
import {
  FLOW_MAX_QUOTE_AGE_MS,
  classifyPrint,
  etDateKey,
  etSessionSpan,
  summarizeFlow,
  type FlowBucket,
  type FlowReason,
  type FlowTotals,
} from "../flow/optionsFlow";
import { parseOccSymbol, type ParsedContract } from "../optionsContract";
import { isTradingDate, sessionSchedule } from "../../sessions/tradingSessions";

/** Only an open regular session is in progress, including exchange half days. */
export function capturedSessionInProgress(session: string, now: number): boolean {
  if (session !== etDateKey(now) || !isTradingDate(session)) return false;
  const { open, close } = sessionSchedule(session);
  return now >= open && now < close;
}

const printTime = (print: OptionPrint): number => Date.parse(print.time);

/**
 * Full scale for the page's two-sided bars: the 95th percentile of the larger
 * side of each bucket that traded. The axis stays
 * linear; the rare bucket past the cap is drawn to it and marked, so one
 * closing block cannot flatten the rest of the session. Never zero.
 */
export function sidedPremiumCap(buckets: readonly FlowBucket[]): number {
  const sides: number[] = [];
  for (const bucket of buckets) {
    const larger = Math.max(bucket.totals.bullishPremium, bucket.totals.bearishPremium);
    if (larger > 0) sides.push(larger);
  }
  if (sides.length === 0) return 1;
  sides.sort((a, b) => a - b);
  const cap = sides[Math.min(sides.length - 1, Math.max(0, Math.ceil(sides.length * 0.95) - 1))];
  return cap > 0 ? cap : 1;
}

/** A tidy axis maximum at or above `value`: 1, 2, 2.5 or 5 × a power of ten. */
export function niceCeiling(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (value <= step * power + 1e-9) return step * power;
  return 10 * power;
}

export interface ContractFlow {
  contract: string;
  /** Null when the symbol is not OCC; the raw symbol is then the label. */
  parsed: ParsedContract | null;
  totals: FlowTotals;
}

/**
 * One row per contract, largest observed premium first (ties by symbol, so
 * the order is stable across polls). Each row's totals are exactly
 * `summarizeFlow` over that contract's prints, so the rows' premium and net
 * sum to the session's own.
 */
export function summarizeContracts(prints: readonly OptionPrint[], maxAgeMs: number): ContractFlow[] {
  const byContract = new Map<string, OptionPrint[]>();
  for (const print of prints) {
    const list = byContract.get(print.contract);
    if (list) list.push(print);
    else byContract.set(print.contract, [print]);
  }
  return [...byContract]
    .map(([contract, list]) => ({ contract, parsed: parseOccSymbol(contract), totals: summarizeFlow(list, maxAgeMs) }))
    .sort((a, b) => b.totals.totalPremium - a.totals.totalPremium || (a.contract < b.contract ? -1 : a.contract > b.contract ? 1 : 0));
}

/**
 * Whether a row can carry a directional figure: the same test `summarizeFlow`
 * applies before it will publish a pressure number. A contract whose prints
 * mostly failed the quote gate shows its premium, never a direction.
 */
export function directionSupported(totals: FlowTotals): boolean {
  return totals.confidence !== "insufficient";
}

/** The `n` largest prints by premium, newest first among equals. */
export function largestPrints(prints: readonly OptionPrint[], n: number): OptionPrint[] {
  return [...prints]
    .filter((print) => print.premium > 0 && Number.isFinite(printTime(print)))
    .sort((a, b) => b.premium - a.premium || printTime(b) - printTime(a) || (a.time < b.time ? 1 : a.time > b.time ? -1 : 0))
    .slice(0, Math.max(0, n));
}

/** Bullish and bearish shares of the directional dollars, or null when there are none. */
export function balanceShares(totals: FlowTotals): { bull: number; bear: number } | null {
  const sided = totals.bullishPremium + totals.bearishPremium;
  if (!(sided > 0)) return null;
  return { bull: totals.bullishPremium / sided, bear: totals.bearishPremium / sided };
}

/**
 * The span the chart frames for a session: the regular 09:30–16:00 ET day,
 * widened to any print that landed outside it (options settle to ~16:15), so
 * no print is dropped from the bars and no hour is invented either side.
 */
export function sessionFrame(session: string, prints: readonly OptionPrint[]): { open: number; close: number } {
  const span = etSessionSpan(session);
  let open = span.open;
  let close = span.close;
  for (const print of prints) {
    const time = printTime(print);
    if (!Number.isFinite(time) || etDateKey(time) !== session) continue;
    if (time < open) open = time;
    if (time >= close) close = time + 1;
  }
  return { open, close };
}

/**
 * Hour lines for a session axis: every ET hour boundary inside the frame.
 * New York is a whole number of hours from UTC, so they fall on UTC hours.
 */
export function sessionHourTicks(open: number, close: number): number[] {
  const HOUR = 3_600_000;
  const ticks: number[] = [];
  for (let t = Math.ceil(open / HOUR) * HOUR; t <= close; t += HOUR) ticks.push(t);
  return ticks;
}

/** Why a print carries no direction, in a word or two for the print list. */
const UNCLASSIFIED_LABEL: Record<Exclude<FlowReason, "ok">, string> = {
  no_premium: "no premium",
  no_quote: "no quote",
  stale_quote: "stale quote",
  crossed_book: "crossed book",
  unreadable_side: "no side",
};

export type PrintReadTone = "bull" | "bear" | "flat" | "none";

/**
 * How one print was read, in words: bullish or bearish (a "lean" when it only
 * finished on one side of the mid), at the mid, or — when it failed the gate —
 * why it carries no side. Straight from `classifyPrint`; nothing re-derived.
 */
export function describePrintRead(print: OptionPrint, maxAgeMs = FLOW_MAX_QUOTE_AGE_MS): { tone: PrintReadTone; label: string } {
  const flow = classifyPrint(print, maxAgeMs);
  if (!flow.classified) return { tone: "none", label: UNCLASSIFIED_LABEL[flow.reason as Exclude<FlowReason, "ok">] ?? "unread" };
  if (flow.bullishSign === 0) return { tone: "flat", label: "at mid" };
  const strength = flow.aggression === 1 ? "" : "lean ";
  const side = flow.lean === "buyer" ? "bought" : "sold";
  return { tone: flow.bullishSign > 0 ? "bull" : "bear", label: `${strength}${flow.bullishSign > 0 ? "bullish" : "bearish"} · ${side}` };
}

/** `$640`, `$12.4K`, `$1.25M` — unsigned; the caller says which side. */
export function formatUsd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e6) return `$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `$${(abs / 1e3).toFixed(0)}K`;
  if (abs >= 1e3) return `$${(abs / 1e3).toFixed(1)}K`;
  return `$${abs.toFixed(0)}`;
}

/** `+$12.4K`, `−$3.1K` (a true minus), and a bare `$0` for nothing. */
export function formatSignedUsd(value: number): string {
  const text = formatUsd(value);
  if (text === "$0") return text;
  return `${value > 0 ? "+" : "−"}${text}`;
}
