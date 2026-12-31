import { describe,expect,it } from "vitest";
import type { OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";
import * as optionsFlow from "../flow/optionsFlow";
import {
buildFlowSeries,
FLOW_MAX_QUOTE_AGE_MS,
classifyPrint,
etSessionSpan,
pressureTier,
printKey,
summarizeFlow,
summarizeFlowBySession,
} from "../flow/optionsFlow";
import { printOf,GATE } from "../flow/optionsFlowTestFixtures";

describe("buildFlowSeries", () => {
  const at = (minute: number, overrides: Partial<OptionPrint> = {}) =>
    printOf({ time: `2026-09-16T14:${String(minute).padStart(2, "0")}:00.000Z`, ...overrides });

  it("buckets onto a fixed grid and keeps genuinely empty buckets", () => {
    const series = buildFlowSeries(
      [
        at(30, { side: "at_ask", premium: 4_000 }),
        at(31, { side: "at_ask", premium: 1_000 }),
        // 14:35 — two empty five-minute buckets sit between these.
        at(45, { side: "at_bid", premium: 2_000 }),
      ],
      { maxAgeMs: GATE, bucketMs: 5 * 60_000 },
    );

    expect(series.buckets).toHaveLength(4);
    expect(series.buckets.map((bucket) => bucket.totals.trades)).toEqual([2, 0, 0, 1]);
    expect(series.buckets[1].totals.pressure).toBeNull();
    expect(series.cumulative).toEqual([5_000, 5_000, 5_000, 3_000]);
    expect(series.peakNetPremium).toBe(5_000);
  });

  it("totals the whole window independently of the bucketing", () => {
    const prints = [at(30, { side: "at_ask", premium: 4_000 }), at(45, { side: "at_bid", premium: 2_000 })];
    const fine = buildFlowSeries(prints, { maxAgeMs: GATE, bucketMs: 60_000 });
    const coarse = buildFlowSeries(prints, { maxAgeMs: GATE, bucketMs: 60 * 60_000 });
    expect(fine.totals.netPremium).toBe(coarse.totals.netPremium);
    expect(fine.totals.pressure).toBe(coarse.totals.pressure);
  });

  it("collects block prints per bucket, largest first", () => {
    const series = buildFlowSeries(
      [
        at(30, { premium: 12_000, contract: "A" }),
        at(31, { premium: 40_000, contract: "B" }),
        at(32, { premium: 500, contract: "C" }),
      ],
      { maxAgeMs: GATE, bucketMs: 5 * 60_000 },
    );
    expect(series.buckets[0].notable.map((print) => print.contract)).toEqual(["B", "A"]);
  });

  it("honours an explicit span so a pane can show the whole session", () => {
    const from = Date.parse("2026-09-16T13:30:00.000Z");
    const to = Date.parse("2026-09-16T15:00:00.000Z");
    const series = buildFlowSeries([at(45, { side: "at_ask" })], {
      maxAgeMs: GATE,
      bucketMs: 30 * 60_000,
      from,
      to,
    });
    expect(series.buckets).toHaveLength(4);
    expect(series.buckets[0].start).toBe(from);
    expect(series.buckets[2].totals.trades).toBe(1);
  });

  it("keeps the headline totals to the prints the bars actually draw", () => {
    const span = {
      from: Date.parse("2026-09-16T14:00:00.000Z"),
      to: Date.parse("2026-09-16T14:59:00.000Z"),
    };
    const series = buildFlowSeries(
      [
        at(30, { side: "at_ask", premium: 4_000 }),
        // 13:00 UTC — before the requested span, so neither bucketed nor counted.
        printOf({ time: "2026-09-16T13:00:00.000Z", side: "at_bid", premium: 90_000 }),
      ],
      { maxAgeMs: GATE, bucketMs: 5 * 60_000, ...span },
    );

    expect(series.totals.trades).toBe(1);
    expect(series.totals.netPremium).toBe(4_000);
    expect(series.buckets.reduce((sum, bucket) => sum + bucket.totals.trades, 0)).toBe(1);
  });

  it("survives an empty tape and unparseable timestamps", () => {
    expect(buildFlowSeries([], { maxAgeMs: GATE, bucketMs: 60_000 }).buckets).toEqual([]);
    const series = buildFlowSeries([printOf({ time: "not-a-time" })], { maxAgeMs: GATE, bucketMs: 60_000 });
    expect(series.buckets).toEqual([]);
    expect(series.totals.trades).toBe(0);
  });
});

describe("etSessionSpan", () => {
  it("frames a summer session at 13:30–20:00 UTC", () => {
    const span = etSessionSpan("2026-09-16");
    expect(new Date(span.open).toISOString()).toBe("2026-09-16T13:30:00.000Z");
    expect(new Date(span.close).toISOString()).toBe("2026-09-16T20:00:00.000Z");
  });

  it("shifts an hour for a winter session rather than assuming the summer offset", () => {
    const span = etSessionSpan("2026-01-15");
    expect(new Date(span.open).toISOString()).toBe("2026-01-15T14:30:00.000Z");
    expect(new Date(span.close).toISOString()).toBe("2026-01-15T21:00:00.000Z");
  });

  it("gets the DST changeover days right on both sides", () => {
    expect(new Date(etSessionSpan("2026-03-06").open).toISOString()).toBe("2026-03-06T14:30:00.000Z");
    expect(new Date(etSessionSpan("2026-03-09").open).toISOString()).toBe("2026-03-09T13:30:00.000Z");
    expect(new Date(etSessionSpan("2026-10-30").open).toISOString()).toBe("2026-10-30T13:30:00.000Z");
    expect(new Date(etSessionSpan("2026-11-02").open).toISOString()).toBe("2026-11-02T14:30:00.000Z");
  });
});

describe("printKey", () => {
  it("separates same-instant prints that differ in size or price", () => {
    const base = printOf();
    expect(printKey(base)).toBe(printKey(printOf()));
    expect(printKey(base)).not.toBe(printKey(printOf({ size: 11 })));
    expect(printKey(base)).not.toBe(printKey(printOf({ price: 1.01 })));
    expect(printKey(base)).not.toBe(printKey(printOf({ contract: "O:UAMY270115P00005000" })));
  });
});

describe("FLOW_MAX_QUOTE_AGE_MS", () => {
  it("is one fixed 60s gate, not a user-selectable set", () => {
    expect(FLOW_MAX_QUOTE_AGE_MS).toBe(60_000);
    // The old 1s/15s/60s/5m picker must not come back through the utils.
    expect("FLOW_QUOTE_GATES" in optionsFlow).toBe(false);
    expect("flowGateById" in optionsFlow).toBe(false);
  });

  it("still keeps a minutes-old quote out of the directional read", () => {
    const stale = printOf({ side: "at_ask", quoteAgeMs: FLOW_MAX_QUOTE_AGE_MS + 1 });
    const fresh = printOf({ side: "at_ask", quoteAgeMs: FLOW_MAX_QUOTE_AGE_MS });
    expect(classifyPrint(stale, FLOW_MAX_QUOTE_AGE_MS)).toMatchObject({ classified: false, reason: "stale_quote" });
    expect(classifyPrint(fresh, FLOW_MAX_QUOTE_AGE_MS).classified).toBe(true);
  });
});

describe("summarizeFlowBySession", () => {
  it("keys each print by its ET session date, not its UTC date", () => {
    const sessions = summarizeFlowBySession(
      [
        // 19:30 and 22:00 ET on the 16th — both still the 16th in New York.
        printOf({ time: "2026-09-16T23:30:00.000Z", premium: 1_000 }),
        printOf({ time: "2026-09-17T02:00:00.000Z", premium: 2_000 }),
        printOf({ time: "2026-09-17T14:00:00.000Z", premium: 4_000 }),
      ],
      GATE,
    );
    expect([...sessions.keys()]).toEqual(["2026-09-16", "2026-09-17"]);
    expect(sessions.get("2026-09-16")?.totalPremium).toBe(3_000);
    expect(sessions.get("2026-09-17")?.totalPremium).toBe(4_000);
  });

  it("gives each session exactly the totals summarizeFlow gives its own prints", () => {
    const day = [
      printOf({ time: "2026-09-15T14:00:00.000Z", side: "at_ask", premium: 5_000 }),
      printOf({ time: "2026-09-15T15:00:00.000Z", side: "at_bid", premium: 2_000 }),
      // Stale: counted in premium, never in direction.
      printOf({ time: "2026-09-15T16:00:00.000Z", side: "at_bid", premium: 9_000, quoteAgeMs: 600_000 }),
    ];
    const sessions = summarizeFlowBySession(day, GATE);
    expect(sessions.get("2026-09-15")).toEqual(summarizeFlow(day, GATE));
    expect(sessions.get("2026-09-15")?.totalPremium).toBe(16_000);
    expect(sessions.get("2026-09-15")?.netPremium).toBe(3_000);
  });

  it("drops the oldest session when the read was truncated, since it may be partial", () => {
    const prints = [
      printOf({ time: "2026-09-16T14:00:00.000Z" }),
      printOf({ time: "2026-09-15T14:00:00.000Z" }),
      printOf({ time: "2026-09-14T19:59:00.000Z" }),
    ];
    expect([...summarizeFlowBySession(prints, GATE, { truncated: true }).keys()]).toEqual([
      "2026-09-15",
      "2026-09-16",
    ]);
    expect([...summarizeFlowBySession(prints, GATE).keys()]).toEqual([
      "2026-09-14",
      "2026-09-15",
      "2026-09-16",
    ]);
  });

  it("skips unparseable timestamps and returns nothing for an empty tape", () => {
    expect(summarizeFlowBySession([], GATE).size).toBe(0);
    expect(summarizeFlowBySession([printOf({ time: "garbage" })], GATE).size).toBe(0);
  });
});

describe("pressureTier", () => {
  it("follows the verdict bands, so colour strength never outruns the reading", () => {
    expect(pressureTier(null)).toBe(0);
    expect(pressureTier(14.9)).toBe(0);
    expect(pressureTier(-15)).toBe(1);
    expect(pressureTier(39.9)).toBe(1);
    expect(pressureTier(-40)).toBe(2);
    expect(pressureTier(69.9)).toBe(2);
    expect(pressureTier(70)).toBe(3);
    expect(pressureTier(-100)).toBe(3);
  });
});
