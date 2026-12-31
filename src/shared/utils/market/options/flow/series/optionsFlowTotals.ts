import type { OptionPrint } from "../../../../../../desktop/api/markets/options/optionsTape";
import { classifyPrint } from "./optionsFlowSide";

export type FlowConfidence = "firm" | "thin" | "insufficient";

/** Half the window's premium must be readable before pressure counts as firm. */
export const FIRM_COVERAGE = 0.5;
/** Below a fifth, no pressure number is published at all. */
export const THIN_COVERAGE = 0.2;
/** A handful of tiny prints is not a reading, however cleanly they classify. */
export const MIN_GROSS_PREMIUM = 1_000;

export interface FlowTotals {
  trades: number;
  classifiedTrades: number;
  balancedTrades: number;
  totalPremium: number;
  classifiedPremium: number;
  /** Signed sum of directional premium: positive is bullish. */
  netPremium: number;
  /** Unsigned sum of the same dollars — the denominator for pressure. */
  grossPremium: number;
  bullishPremium: number;
  bearishPremium: number;
  callPremium: number;
  putPremium: number;
  /** Directional premium split by contract right, both signed bullish-positive. */
  callNetPremium: number;
  putNetPremium: number;
  /** -100..+100, or null when the window cannot support a number. */
  pressure: number | null;
  /** Classified premium as a share of all premium in the window. */
  coverage: number | null;
  confidence: FlowConfidence;
}

export const EMPTY_FLOW_TOTALS: FlowTotals = {
  trades: 0,
  classifiedTrades: 0,
  balancedTrades: 0,
  totalPremium: 0,
  classifiedPremium: 0,
  netPremium: 0,
  grossPremium: 0,
  bullishPremium: 0,
  bearishPremium: 0,
  callPremium: 0,
  putPremium: 0,
  callNetPremium: 0,
  putNetPremium: 0,
  pressure: null,
  coverage: null,
  confidence: "insufficient",
};

/**
 * Aggregate a window of prints.
 *
 * `pressure` is net directional premium over gross directional premium, so it
 * is bounded, unit-free and reads directly: +62 means 62% of the dollars that
 * had a readable direction leaned bullish. Prints that failed the gate are
 * absent from both sides of that ratio — they never dilute it and never pad it
 * — which is exactly why `coverage` is reported next to it.
 */
export function summarizeFlow(prints: OptionPrint[], maxAgeMs: number): FlowTotals {
  const totals: FlowTotals = { ...EMPTY_FLOW_TOTALS };

  for (const print of prints) {
    const premium = print.premium > 0 ? print.premium : 0;
    totals.trades += 1;
    totals.totalPremium += premium;
    if (print.right === "call") totals.callPremium += premium;
    else totals.putPremium += premium;

    const flow = classifyPrint(print, maxAgeMs);
    if (!flow.classified) continue;

    totals.classifiedTrades += 1;
    totals.classifiedPremium += premium;
    totals.netPremium += flow.directionalPremium;
    totals.grossPremium += flow.grossPremium;
    if (flow.bullishSign > 0) totals.bullishPremium += flow.grossPremium;
    else if (flow.bullishSign < 0) totals.bearishPremium += flow.grossPremium;
    else totals.balancedTrades += 1;

    if (print.right === "call") totals.callNetPremium += flow.directionalPremium;
    else totals.putNetPremium += flow.directionalPremium;
  }

  totals.coverage = totals.totalPremium > 0 ? totals.classifiedPremium / totals.totalPremium : null;

  const coverage = totals.coverage ?? 0;
  if (totals.grossPremium >= MIN_GROSS_PREMIUM && coverage >= FIRM_COVERAGE) {
    totals.confidence = "firm";
  } else if (totals.grossPremium > 0 && coverage >= THIN_COVERAGE) {
    totals.confidence = "thin";
  } else {
    totals.confidence = "insufficient";
  }

  // No number is better than a number nobody should act on.
  totals.pressure =
    totals.confidence === "insufficient" ? null : (totals.netPremium / totals.grossPremium) * 100;

  return totals;
}

export type FlowVerdict =
  | "aggressively bullish"
  | "bullish"
  | "leaning bullish"
  | "balanced"
  | "leaning bearish"
  | "bearish"
  | "aggressively bearish"
  | "not enough readable flow";

/** Pressure magnitudes where a reading becomes leaning, directional, aggressive. */
const PRESSURE_BANDS = [15, 40, 70] as const;

/** Fixed bands, so the same pressure always reads the same way. */
export function flowVerdict(pressure: number | null): FlowVerdict {
  if (pressure === null) return "not enough readable flow";
  const tier = pressureTier(pressure);
  if (tier === 0) return "balanced";
  const bullish = pressure > 0;
  if (tier === 1) return bullish ? "leaning bullish" : "leaning bearish";
  if (tier === 2) return bullish ? "bullish" : "bearish";
  return bullish ? "aggressively bullish" : "aggressively bearish";
}

/**
 * Emphasis for a pressure reading, 0 (balanced or unreadable) to 3, on the same
 * bands as the verdict — so a cell can never be painted stronger than its
 * reading would be worded.
 */
export function pressureTier(pressure: number | null): 0 | 1 | 2 | 3 {
  if (pressure === null) return 0;
  const magnitude = Math.abs(pressure);
  if (magnitude < PRESSURE_BANDS[0]) return 0;
  if (magnitude < PRESSURE_BANDS[1]) return 1;
  if (magnitude < PRESSURE_BANDS[2]) return 2;
  return 3;
}

export type FlowTone = "bull" | "bear" | "flat";

/**
 * Colour tone for a pressure reading.
 *
 * Derived from the verdict rather than re-tested against the band edges, so a
 * reading can never be worded "balanced" while being painted green.
 */
export function flowTone(pressure: number | null): FlowTone {
  const verdict = flowVerdict(pressure);
  if (verdict.endsWith("bullish")) return "bull";
  if (verdict.endsWith("bearish")) return "bear";
  return "flat";
}
