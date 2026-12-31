import type { OptionPrint,TradeSide } from "../../../../../../desktop/api/markets/options/optionsTape";

/**
 * How fresh the matched NBBO must be for a print to carry direction: 60s.
 *
 * One fixed gate rather than a setting — nobody should have to tune it to get
 * an honest read. Tighter gates classify very little of this tape (1s keeps
 * ~25% of prints); 60s keeps ~45% of prints and ~42% of premium, which is
 * enough to read while still excluding the minutes-old matches in the tail.
 */
export const FLOW_MAX_QUOTE_AGE_MS = 60_000;

/** Why a print was or was not usable. Surfaced so exclusions stay auditable. */
export type FlowReason =
  | "ok"
  | "no_premium"
  | "no_quote"
  | "stale_quote"
  | "crossed_book"
  | "unreadable_side";

export type FlowLean = "buyer" | "seller" | "balanced";

export interface PrintFlow {
  reason: FlowReason;
  /** True when the print cleared the gate, including balanced (mid) prints. */
  classified: boolean;
  /** 1 at or through the touch, 0.5 inside the spread, 0 at the mid. */
  aggression: 0 | 0.5 | 1;
  /** Who crossed the spread, before call/put is taken into account. */
  lean: FlowLean;
  /** Lean folded with call/put: +1 bullish, -1 bearish, 0 balanced. */
  bullishSign: -1 | 0 | 1;
  /** premium x aggression x bullishSign — signed dollars. */
  directionalPremium: number;
  /** premium x aggression — the dollars that had a direction to give. */
  grossPremium: number;
}

/**
 * Aggression by where the print landed against its own NBBO.
 *
 * This is the Lee-Ready quote rule with one extra step: a print that lifted the
 * offer or hit the bid outright counts fully, while one that merely finished on
 * the buyer's or seller's side of the mid counts half. Prints exactly at the
 * mid are real and classified, but express no direction, so they land at zero.
 */
const SIDE_RULES: Record<TradeSide, { aggression: 0 | 0.5 | 1; lean: FlowLean } | null> = {
  above_ask: { aggression: 1, lean: "buyer" },
  at_ask: { aggression: 1, lean: "buyer" },
  above_mid: { aggression: 0.5, lean: "buyer" },
  mid: { aggression: 0, lean: "balanced" },
  below_mid: { aggression: 0.5, lean: "seller" },
  at_bid: { aggression: 1, lean: "seller" },
  below_bid: { aggression: 1, lean: "seller" },
  // The print sat outside a book we cannot reconcile, so no direction is taken.
  outside_quote: null,
  unknown: null,
};

const UNCLASSIFIED: Omit<PrintFlow, "reason"> = {
  classified: false,
  aggression: 0,
  lean: "balanced",
  bullishSign: 0,
  directionalPremium: 0,
  grossPremium: 0,
};

/**
 * Read one print.
 *
 * A bought call and a sold put are both bullish; a sold call and a bought put
 * are both bearish. That is the only place call/put enters the arithmetic.
 */
export function classifyPrint(print: OptionPrint, maxAgeMs: number): PrintFlow {
  if (!(print.premium > 0)) return { reason: "no_premium", ...UNCLASSIFIED };
  if (print.quoteSource === null || print.quoteSource === "none") {
    return { reason: "no_quote", ...UNCLASSIFIED };
  }
  if (print.quoteAgeMs === null || print.quoteAgeMs > maxAgeMs) {
    return { reason: "stale_quote", ...UNCLASSIFIED };
  }
  if (print.bid === null || print.ask === null || print.ask <= print.bid) {
    return { reason: "crossed_book", ...UNCLASSIFIED };
  }

  const rule = print.side === null ? null : SIDE_RULES[print.side];
  if (rule === null || rule === undefined) return { reason: "unreadable_side", ...UNCLASSIFIED };

  const leanSign = rule.lean === "buyer" ? 1 : rule.lean === "seller" ? -1 : 0;
  const bullishSign = (leanSign * (print.right === "call" ? 1 : -1)) as -1 | 0 | 1;
  const grossPremium = print.premium * rule.aggression;

  return {
    reason: "ok",
    classified: true,
    aggression: rule.aggression,
    lean: rule.lean,
    bullishSign,
    directionalPremium: grossPremium * bullishSign,
    grossPremium,
  };
}
