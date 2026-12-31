import { describe, expect, it } from "vitest";
import type { FlowTape, OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";
import { FLOW_MAX_QUOTE_AGE_MS, summarizeFlow } from "../flow/optionsFlow";
import { capturedSessionRows, filterStockFlowPrints, historicalStockFlowBuckets, intradayStockFlowBuckets, sortStockFlowPrints } from "./optionsFlowStockAdapter";

function print(overrides: Partial<OptionPrint> = {}): OptionPrint {
  return {
    time: "2026-10-09T15:00:00.000Z", contract: "O:UAMY281020C00005000", expiration: "2028-10-20", right: "call",
    strike: 5, price: 1, size: 10, premium: 1000, exchange: 1, conditions: null,
    bid: 0.9, ask: 1.1, bidSize: 10, askSize: 12, mid: 1, spread: 0.2, spreadPct: 20,
    quoteAgeMs: 500, quoteSource: "rest_nbbo", side: "at_ask", captureSource: "rest_recovery",
    iv: null, delta: null, gamma: null, openInterest: null, spot: null,
    ...overrides,
  };
}

describe("UAMY tape to stock-flow adapter", () => {
  it("keeps observed premium even when stale NBBO excludes direction", () => {
    const fresh = print();
    const stale = print({ time: "2026-10-09T15:01:00.000Z", premium: 9000, quoteAgeMs: FLOW_MAX_QUOTE_AGE_MS + 1 });
    const totals = summarizeFlow([fresh, stale], FLOW_MAX_QUOTE_AGE_MS);
    expect(totals.totalPremium).toBe(10_000);
    expect(totals.classifiedPremium).toBe(1000);
    expect(totals.bullishPremium).toBe(1000);
    expect(totals.coverage).toBe(0.1);
    expect(filterStockFlowPrints([fresh, stale], "bullish", null, 300_000, null)).toEqual([fresh]);
    expect(filterStockFlowPrints([fresh, stale], "all", null, 300_000, null)).toEqual([fresh, stale]);
  });

  it("uses only captured fields for buckets, filters and sorting", () => {
    const call = print({ time: "2026-10-09T15:01:00.000Z", premium: 1200 });
    const put = print({ time: "2026-10-09T15:06:00.000Z", contract: "O:UAMY281020P00005000", right: "put", side: "at_bid", premium: 2000, size: 20 });
    const start = Date.parse("2026-10-09T15:00:00.000Z");
    const buckets = intradayStockFlowBuckets([call, put], start, start + 900_000, 300_000);
    expect(buckets).toHaveLength(3);
    expect(buckets.map((row) => [row.callPremium, row.putPremium, row.prints])).toEqual([[1200, 0, 1], [0, 2000, 1], [0, 0, 0]]);
    expect(filterStockFlowPrints([call, put], "puts", start + 300_000, 300_000, null)).toEqual([put]);
    expect(filterStockFlowPrints([call, put], "all", null, 300_000, call.contract)).toEqual([call]);
    expect(sortStockFlowPrints([call, put], "premium", "desc")).toEqual([put, call]);
    expect(call.openInterest).toBeNull();
    expect(call.iv).toBeNull();
    expect(call.delta).toBeNull();
  });

  it("charts only retained sessions and drops a row-limited oldest session", () => {
    const rows = [print({ time: "2026-10-09T15:00:00Z", premium: 3000 }), print({ time: "2026-10-08T15:00:00Z", premium: 2000 }), print({ time: "2026-10-07T15:00:00Z", premium: 1000 })];
    const tape: FlowTape = { prints: rows, truncated: true, fetchedAt: 0 };
    const sessions = capturedSessionRows(tape, "2026-10-09");
    expect(sessions.map((session) => session.date)).toEqual(["2026-10-08", "2026-10-09"]);
    expect(sessions[1].partial).toBe(true);
    expect(historicalStockFlowBuckets(sessions).map((bucket) => bucket.callPremium)).toEqual([2000, 3000]);
  });
});
