import { printOf,GATE } from "./optionsFlowTestFixtures";
import { describe,expect,it } from "vitest";
import type { TradeSide } from "../../../../../desktop/api/markets/options/optionsTape";
import { classifyPrint,flowTone,flowVerdict,printWeight,summarizeFlow } from "./optionsFlow";

/**
 * Prints default to a clean, fresh, two-sided book so each test only has to
 * state the one thing it is actually about.
 */




describe("classifyPrint", () => {
  it("reads a lifted offer on a call as bullish at full aggression", () => {
    const flow = classifyPrint(printOf({ side: "at_ask", right: "call" }), GATE);
    expect(flow).toMatchObject({
      reason: "ok",
      classified: true,
      aggression: 1,
      lean: "buyer",
      bullishSign: 1,
      directionalPremium: 1_000,
      grossPremium: 1_000,
    });
  });

  it("reads a lifted offer on a put as bearish — buying puts is not bullish", () => {
    const flow = classifyPrint(printOf({ side: "at_ask", right: "put" }), GATE);
    expect(flow.bullishSign).toBe(-1);
    expect(flow.directionalPremium).toBe(-1_000);
    expect(flow.grossPremium).toBe(1_000);
  });

  it("reads a put hitting the bid as bullish — a sold put leans long", () => {
    const flow = classifyPrint(printOf({ side: "at_bid", right: "put" }), GATE);
    expect(flow.lean).toBe("seller");
    expect(flow.bullishSign).toBe(1);
    expect(flow.directionalPremium).toBe(1_000);
  });

  it("halves prints that only finished on one side of the mid", () => {
    const flow = classifyPrint(printOf({ side: "above_mid" }), GATE);
    expect(flow.aggression).toBe(0.5);
    expect(flow.directionalPremium).toBe(500);
    expect(flow.grossPremium).toBe(500);
  });

  it("classifies a mid print but gives it no direction", () => {
    const flow = classifyPrint(printOf({ side: "mid" }), GATE);
    expect(flow.classified).toBe(true);
    expect(flow.bullishSign).toBe(0);
    expect(flow.directionalPremium).toBe(0);
    expect(flow.grossPremium).toBe(0);
  });

  it("refuses a print whose matched quote is older than the gate", () => {
    const flow = classifyPrint(printOf({ quoteAgeMs: 60_001 }), GATE);
    expect(flow).toMatchObject({ reason: "stale_quote", classified: false, directionalPremium: 0 });
  });

  it("accepts a print exactly at the gate", () => {
    expect(classifyPrint(printOf({ quoteAgeMs: GATE }), GATE).classified).toBe(true);
  });

  it("refuses a print with no quote context at all", () => {
    expect(classifyPrint(printOf({ quoteSource: "none", quoteAgeMs: null }), GATE).reason).toBe("no_quote");
    expect(classifyPrint(printOf({ quoteSource: null, quoteAgeMs: null }), GATE).reason).toBe("no_quote");
  });

  it("refuses a crossed or locked book even when the quote is fresh", () => {
    expect(classifyPrint(printOf({ bid: 1.1, ask: 1 }), GATE).reason).toBe("crossed_book");
    expect(classifyPrint(printOf({ bid: 1, ask: 1 }), GATE).reason).toBe("crossed_book");
    expect(classifyPrint(printOf({ bid: null }), GATE).reason).toBe("crossed_book");
  });

  it("never invents a direction for an unknown or out-of-book side", () => {
    for (const side of ["unknown", "outside_quote"] as TradeSide[]) {
      const flow = classifyPrint(printOf({ side }), GATE);
      expect(flow.reason).toBe("unreadable_side");
      expect(flow.classified).toBe(false);
      expect(flow.bullishSign).toBe(0);
    }
    expect(classifyPrint(printOf({ side: null }), GATE).reason).toBe("unreadable_side");
  });

  it("ignores a zero-premium print", () => {
    expect(classifyPrint(printOf({ premium: 0 }), GATE).reason).toBe("no_premium");
  });
});

describe("summarizeFlow", () => {
  it("scores pressure off classified dollars only, and reports the coverage", () => {
    const totals = summarizeFlow(
      [
        printOf({ side: "at_ask", right: "call", premium: 6_000 }),
        printOf({ side: "at_bid", right: "call", premium: 2_000 }),
        // Stale: counted in total premium, absent from both sides of the ratio.
        printOf({ side: "at_bid", right: "call", premium: 12_000, quoteAgeMs: 900_000 }),
      ],
      GATE,
    );

    expect(totals.netPremium).toBe(4_000);
    expect(totals.grossPremium).toBe(8_000);
    expect(totals.pressure).toBeCloseTo(50, 6);
    expect(totals.totalPremium).toBe(20_000);
    expect(totals.classifiedPremium).toBe(8_000);
    expect(totals.coverage).toBeCloseTo(0.4, 6);
    expect(totals.confidence).toBe("thin");
  });

  it("publishes no pressure number when almost nothing could be classified", () => {
    const totals = summarizeFlow(
      [
        printOf({ side: "at_ask", premium: 500 }),
        printOf({ side: "at_bid", premium: 40_000, quoteAgeMs: 900_000 }),
      ],
      GATE,
    );

    expect(totals.coverage).toBeLessThan(0.2);
    expect(totals.confidence).toBe("insufficient");
    expect(totals.pressure).toBeNull();
    // The raw dollars are still there — only the normalised score is withheld.
    expect(totals.netPremium).toBe(500);
  });

  it("withholds a pressure number when the classified dollars are trivial", () => {
    const totals = summarizeFlow([printOf({ side: "at_ask", premium: 40 })], GATE);
    expect(totals.coverage).toBe(1);
    expect(totals.confidence).toBe("thin");
    expect(totals.pressure).toBeCloseTo(100, 6);
  });

  it("calls a well-covered window firm", () => {
    const totals = summarizeFlow(
      [
        printOf({ side: "at_ask", premium: 9_000 }),
        printOf({ side: "at_bid", premium: 1_000, quoteAgeMs: 900_000 }),
      ],
      GATE,
    );
    expect(totals.coverage).toBeCloseTo(0.9, 6);
    expect(totals.confidence).toBe("firm");
  });

  it("keeps the call and put sides separable and bullish-positive on both", () => {
    const totals = summarizeFlow(
      [
        printOf({ side: "at_ask", right: "call", premium: 3_000 }),
        printOf({ side: "at_ask", right: "put", premium: 1_000 }),
        printOf({ side: "at_bid", right: "put", premium: 500 }),
      ],
      GATE,
    );
    expect(totals.callPremium).toBe(3_000);
    expect(totals.putPremium).toBe(1_500);
    expect(totals.callNetPremium).toBe(3_000);
    expect(totals.putNetPremium).toBe(-500);
    expect(totals.bullishPremium).toBe(3_500);
    expect(totals.bearishPremium).toBe(1_000);
  });

  it("returns an empty, number-free summary for no prints", () => {
    const totals = summarizeFlow([], GATE);
    expect(totals).toMatchObject({ trades: 0, pressure: null, coverage: null, confidence: "insufficient" });
  });

  it("tightening the gate can only remove prints, never add them", () => {
    const prints = [
      printOf({ side: "at_ask", premium: 5_000, quoteAgeMs: 500 }),
      printOf({ side: "at_bid", premium: 5_000, quoteAgeMs: 30_000 }),
    ];
    expect(summarizeFlow(prints, 60_000).classifiedTrades).toBe(2);
    expect(summarizeFlow(prints, 1_000).classifiedTrades).toBe(1);
    expect(summarizeFlow(prints, 1_000).pressure).toBeCloseTo(100, 6);
  });
});

describe("flowVerdict", () => {
  it("maps pressure onto fixed bands", () => {
    expect(flowVerdict(null)).toBe("not enough readable flow");
    expect(flowVerdict(0)).toBe("balanced");
    expect(flowVerdict(14.9)).toBe("balanced");
    expect(flowVerdict(15)).toBe("leaning bullish");
    expect(flowVerdict(-15)).toBe("leaning bearish");
    expect(flowVerdict(40)).toBe("bullish");
    expect(flowVerdict(-69.9)).toBe("bearish");
    expect(flowVerdict(70)).toBe("aggressively bullish");
    expect(flowVerdict(-100)).toBe("aggressively bearish");
  });
});

describe("flowTone", () => {
  it("never paints a reading a colour its wording contradicts", () => {
    for (let pressure = -100; pressure <= 100; pressure += 0.1) {
      const verdict = flowVerdict(pressure);
      const tone = flowTone(pressure);
      if (verdict === "balanced") expect(tone).toBe("flat");
      else if (verdict.endsWith("bullish")) expect(tone).toBe("bull");
      else expect(tone).toBe("bear");
    }
    expect(flowTone(null)).toBe("flat");
  });

  it("treats the band edge as balanced on both sides", () => {
    expect(flowTone(14.95)).toBe("flat");
    expect(flowTone(-14.95)).toBe("flat");
    expect(flowTone(15)).toBe("bull");
  });
});

describe("printWeight", () => {
  it("tiers on premium or contract count, whichever qualifies", () => {
    expect(printWeight(printOf({ premium: 10_000, size: 1 }))).toBe("block");
    expect(printWeight(printOf({ premium: 10, size: 250 }))).toBe("block");
    expect(printWeight(printOf({ premium: 2_500, size: 1 }))).toBe("large");
    expect(printWeight(printOf({ premium: 10, size: 100 }))).toBe("large");
    expect(printWeight(printOf({ premium: 64, size: 1 }))).toBe("ordinary");
  });
});
