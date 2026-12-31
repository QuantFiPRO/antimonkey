import { printOf as optionPrint } from "../flow/optionsFlowTestFixtures";
import { describe, expect, it } from "vitest";
import type { OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";
import { FLOW_MAX_QUOTE_AGE_MS, buildFlowSeries, etSessionSpan, summarizeFlow } from "../flow/optionsFlow";
import {
  balanceShares,
  capturedSessionInProgress,
  describePrintRead,
  directionSupported,
  formatSignedUsd,
  formatUsd,
  largestPrints,
  niceCeiling,
  sessionFrame,
  sessionHourTicks,
  sidedPremiumCap,
  summarizeContracts,
} from "./optionsFlowView";

describe("captured session progress", () => {
  it.each([
    ["2026-10-26", "2026-10-26T13:29:59Z", false],
    ["2026-10-26", "2026-10-26T13:30:00Z", true],
    ["2026-10-26", "2026-10-26T19:59:59Z", true],
    ["2026-10-26", "2026-10-26T20:00:00Z", false],
    ["2026-10-26", "2026-10-27T03:37:00Z", false], // 10:37 PM Central
    ["2026-10-23", "2026-10-26T15:00:00Z", false],
    ["2026-11-02", "2026-11-02T14:30:00Z", true], // after DST
    ["2026-11-02", "2026-11-02T21:00:00Z", false],
    ["2026-11-27", "2026-11-27T17:59:59Z", true],
    ["2026-11-27", "2026-11-27T18:00:00Z", false], // half day
    ["2026-11-26", "2026-11-26T16:00:00Z", false], // holiday
    ["2026-10-25", "2026-10-25T16:00:00Z", false], // weekend
  ])("marks %s at %s as in progress: %s", (session, stamp, expected) => {
    expect(capturedSessionInProgress(session, Date.parse(stamp))).toBe(expected);
  });
});

const SESSION = "2026-09-16";
const OPEN = etSessionSpan(SESSION).open;
const at = (minutes: number) => new Date(OPEN + minutes * 60_000).toISOString();

const printOf = (overrides: Partial<OptionPrint> = {}) => optionPrint({ time: at(30), ...overrides });

const PUT = { contract: "O:UAMY261030P00004000", right: "put" as const, strike: 4 };

/** A session with every kind of print: bought and sold calls and puts, a mid print, stale and unquoted prints. */
const TAPE: OptionPrint[] = [
  printOf({ time: at(5), premium: 4_000, side: "at_ask" }), // bullish
  printOf({ time: at(12), premium: 1_500, side: "at_bid" }), // bearish (sold call)
  printOf({ time: at(20), premium: 2_000, side: "above_mid" }), // half bullish
  printOf({ ...PUT, time: at(25), premium: 3_000, side: "at_ask" }), // bearish (bought put)
  printOf({ ...PUT, time: at(40), premium: 900, side: "at_bid" }), // bullish (sold put)
  printOf({ ...PUT, time: at(41), premium: 500, side: "mid" }), // classified, no side
  printOf({ time: at(55), premium: 12_000, side: "at_ask", quoteAgeMs: 9 * 60_000 }), // stale: no direction
  printOf({ ...PUT, time: at(70), premium: 700, side: "at_bid", quoteSource: "none", quoteAgeMs: null }), // no quote
  printOf({ time: at(392), premium: 650, side: "at_ask" }), // 16:02 ET — after the bell
];

describe("contract rows", () => {
  const rows = summarizeContracts(TAPE, FLOW_MAX_QUOTE_AGE_MS);
  const session = summarizeFlow(TAPE, FLOW_MAX_QUOTE_AGE_MS);

  it("rank by observed premium and add up to the session, field by field", () => {
    expect(rows.map((row) => row.contract)).toEqual(["O:UAMY261030C00005000", "O:UAMY261030P00004000"]);
    for (const field of ["totalPremium", "netPremium", "bullishPremium", "bearishPremium", "grossPremium", "classifiedPremium", "trades", "classifiedTrades"] as const) {
      expect(rows.reduce((sum, row) => sum + row.totals[field], 0), field).toBeCloseTo(session[field], 6);
    }
  });

  it("are exactly what the focused page shows for that contract", () => {
    for (const row of rows) {
      const focused = TAPE.filter((print) => print.contract === row.contract);
      expect(summarizeFlow(focused, FLOW_MAX_QUOTE_AGE_MS)).toEqual(row.totals);
    }
  });

  it("parse their symbol for display and keep the raw one as identity", () => {
    expect(rows[1].parsed).toEqual({ root: "UAMY", expiration: "2026-10-30", right: "put", strike: 4 });
    const odd = summarizeContracts([printOf({ contract: "WEIRD" })], FLOW_MAX_QUOTE_AGE_MS);
    expect(odd[0]).toMatchObject({ contract: "WEIRD", parsed: null });
  });

  it("only claim a direction where the gate let enough through", () => {
    const stale = summarizeContracts([printOf({ quoteAgeMs: 10 * 60_000 }), printOf({ quoteAgeMs: 20 * 60_000 })], FLOW_MAX_QUOTE_AGE_MS)[0];
    expect(directionSupported(stale.totals)).toBe(false);
    expect(stale.totals.netPremium).toBe(0);
    expect(stale.totals.totalPremium).toBe(2_000);
    expect(directionSupported(rows[0].totals)).toBe(true);
  });
});

describe("classification invariants the page relies on", () => {
  const session = summarizeFlow(TAPE, FLOW_MAX_QUOTE_AGE_MS);

  it("never counts an unclassified print toward bullish, bearish or net, but always toward what printed", () => {
    const unread = TAPE.filter((print) => describePrintRead(print).tone === "none");
    expect(unread).toHaveLength(2);
    const withoutUnread = summarizeFlow(TAPE.filter((print) => !unread.includes(print)), FLOW_MAX_QUOTE_AGE_MS);
    expect(withoutUnread.bullishPremium).toBe(session.bullishPremium);
    expect(withoutUnread.bearishPremium).toBe(session.bearishPremium);
    expect(withoutUnread.netPremium).toBe(session.netPremium);
    expect(session.totalPremium - withoutUnread.totalPremium).toBe(12_000 + 700);
  });

  it("nets bullish minus bearish, and the running net ends on the session's net", () => {
    expect(session.netPremium).toBeCloseTo(session.bullishPremium - session.bearishPremium, 9);
    const frame = sessionFrame(SESSION, TAPE);
    const series = buildFlowSeries(TAPE, { maxAgeMs: FLOW_MAX_QUOTE_AGE_MS, bucketMs: 5 * 60_000, from: frame.open, to: frame.close - 1 });
    expect(series.cumulative[series.cumulative.length - 1]).toBeCloseTo(session.netPremium, 9);
    for (let i = 0; i < series.buckets.length; i++) {
      const before = i === 0 ? 0 : series.cumulative[i - 1];
      expect(series.cumulative[i] - before).toBeCloseTo(series.buckets[i].totals.bullishPremium - series.buckets[i].totals.bearishPremium, 9);
    }
    expect(series.totals).toEqual(session);
  });

  it("splits the directional dollars into shares that sum to one, or none at all", () => {
    const shares = balanceShares(session)!;
    expect(shares.bull + shares.bear).toBeCloseTo(1, 12);
    expect(shares.bull).toBeCloseTo(session.bullishPremium / (session.bullishPremium + session.bearishPremium), 12);
    expect(balanceShares(summarizeFlow([printOf({ side: "mid" })], FLOW_MAX_QUOTE_AGE_MS))).toBeNull();
  });

  it("words each print's read straight from the classifier", () => {
    expect(TAPE.map((print) => describePrintRead(print).label)).toEqual([
      "bullish · bought",
      "bearish · sold",
      "lean bullish · bought",
      "bearish · bought",
      "bullish · sold",
      "at mid",
      "stale quote",
      "no quote",
      "bullish · bought",
    ]);
  });
});

describe("the session frame", () => {
  it("is the regular day, widened to a print after the bell but never invented", () => {
    const span = etSessionSpan(SESSION);
    expect(sessionFrame(SESSION, [])).toEqual(span);
    const frame = sessionFrame(SESSION, TAPE);
    expect(frame.open).toBe(span.open);
    expect(frame.close).toBe(Date.parse(at(392)) + 1);
    // A print from another session does not stretch this one.
    expect(sessionFrame(SESSION, [printOf({ time: "2026-09-17T15:00:00.000Z" })])).toEqual(span);
  });

  it("ticks every ET hour inside it", () => {
    const span = etSessionSpan(SESSION);
    const ticks = sessionHourTicks(span.open, span.close);
    expect(ticks).toHaveLength(7); // 10:00 … 16:00
    expect(ticks.every((tick) => tick % 3_600_000 === 0)).toBe(true);
    expect(ticks[0]).toBe(span.open + 30 * 60_000);
  });

  it("keeps every print of the session in the bars, including the late one", () => {
    const frame = sessionFrame(SESSION, TAPE);
    const series = buildFlowSeries(TAPE, { maxAgeMs: FLOW_MAX_QUOTE_AGE_MS, bucketMs: 5 * 60_000, from: frame.open, to: frame.close - 1 });
    expect(series.buckets.reduce((sum, bucket) => sum + bucket.totals.trades, 0)).toBe(TAPE.length);
  });
});

describe("scales and lists", () => {
  it("caps the two-sided bars at the 95th-percentile side, never at zero", () => {
    const series = buildFlowSeries(TAPE, { maxAgeMs: FLOW_MAX_QUOTE_AGE_MS, bucketMs: 5 * 60_000 });
    const sides = series.buckets.map((bucket) => Math.max(bucket.totals.bullishPremium, bucket.totals.bearishPremium)).filter((value) => value > 0);
    expect(sidedPremiumCap(series.buckets)).toBeLessThanOrEqual(Math.max(...sides));
    expect(sidedPremiumCap([])).toBe(1);
  });

  it("rounds an axis up to 1, 2, 2.5 or 5 of a power of ten", () => {
    expect([0, 0.4, 1, 3, 7_400, 12_000, 26_000, 51_000].map(niceCeiling)).toEqual([1, 0.5, 1, 5, 10_000, 20_000, 50_000, 100_000]);
  });

  it("lists the largest prints first, newest first among equals", () => {
    const largest = largestPrints(TAPE, 3);
    expect(largest.map((print) => print.premium)).toEqual([12_000, 4_000, 3_000]);
    const tie = largestPrints([printOf({ time: at(1) }), printOf({ time: at(9) })], 2);
    expect(tie[0].time).toBe(at(9));
    expect(largestPrints(TAPE, 0)).toEqual([]);
  });

  it("formats dollars compactly, with a true minus", () => {
    expect([640, 1_250, 12_400, 1_250_000].map(formatUsd)).toEqual(["$640", "$1.3K", "$12K", "$1.25M"]);
    expect(formatSignedUsd(3_100)).toBe("+$3.1K");
    expect(formatSignedUsd(-3_100)).toBe("−$3.1K");
    expect(formatSignedUsd(0)).toBe("$0");
  });
});
