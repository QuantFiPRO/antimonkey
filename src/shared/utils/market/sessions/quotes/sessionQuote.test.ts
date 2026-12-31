import { describe, expect, it } from "vitest";
import capture from "../../historical/fixtures/afterhours-uamy-2026-10-26.json";
import { parseYahooBars, parseYahooQuote } from "../prices/yahooMarket";
import { emptyChartSnapshot } from "../../../chart/series/chartSeries";
import { sessionQuote } from "./sessionQuote";

const now = Date.parse("2026-10-27T03:30Z");
const closeTime = Date.parse("2026-10-26T20:00Z");
function source() {
  const snapshot = emptyChartSnapshot("UAMY", now);
  snapshot.tiers["1d"] = parseYahooBars(capture.daily);
  snapshot.tiers["1m"] = parseYahooBars(capture.minute, "1m");
  return { snapshot, quote: parseYahooQuote(capture.daily, "UAMY")! };
}
describe("sourced regular versus extended-session display quotes", () => {
  it("reproduces the captured 3.06 prior close, 2.85 regular close and 2.9098 latest after-hours observation", () => {
    const { snapshot, quote } = source(), original = structuredClone({ snapshot, quote });
    const display = sessionQuote(quote, snapshot.tiers, now);
    expect(display.price).toBe(2.9098);
    expect(display.timestamp).toBe(Date.parse("2026-10-26T23:59:37Z"));
    expect(display.previousClose).toBeCloseTo(3.06);
    expect(display.regularClose).toEqual({ price: 2.85, time: closeTime });
    expect(display.changePercent).toBeCloseTo((2.9098 - 2.85) / 2.85 * 100);
    expect(display.regularChangePercent).toBeCloseTo(-6.86274, 4);
    expect({ snapshot, quote }).toEqual(original);
  });
  it("retains regular-session day performance before after-hours and never treats a pre-close quote as the official close", () => {
    const { snapshot, quote } = source();
    const intraday = { ...quote, price: 2.86, timestamp: closeTime - 60_000 };
    snapshot.tiers["1d"] = snapshot.tiers["1d"].slice(0, -1);
    const display = sessionQuote(intraday, snapshot.tiers, closeTime - 30_000);
    expect(display.price).toBe(2.86);
    expect(display.changePercent).toBeCloseTo((2.86 - quote.previousClose) / quote.previousClose * 100);
    expect(display.regularClose?.time).toBeLessThan(closeTime);
    // After hours, an absent current close stays unavailable rather than using Friday's close.
    const extended = sessionQuote(intraday, snapshot.tiers, now);
    expect(extended.price).toBe(2.9098);
    expect(extended.regularClose).toBeNull();
    expect(extended.changePercent).toBeNull();
  });
  it("uses a completed daily close when quote metadata is missing and rejects future/older minute observations", () => {
    const { snapshot, quote } = source();
    expect(sessionQuote(null, snapshot.tiers, now).regularClose?.price).toBeCloseTo(2.85);
    snapshot.tiers["1m"] = snapshot.tiers["1m"].map(bar => ({ ...bar, time: bar.time - 7 * 86_400_000 }));
    expect(sessionQuote(quote, snapshot.tiers, now).price).toBe(2.85);
    snapshot.tiers["1m"].push({ ...snapshot.tiers["1m"][0], time: now + 60_000, close: 99 });
    expect(sessionQuote(quote, snapshot.tiers, now).price).toBe(2.85);
  });
  it("uses the last completed close for next-day premarket without inheriting the older daily return baseline", () => {
    const { snapshot, quote } = source();
    const time = Date.parse("2026-10-27T08:05Z");
    snapshot.tiers["1m"].push({ ...snapshot.tiers["1m"][0], time, close: 2.95 });
    const display = sessionQuote(quote, snapshot.tiers, time + 30_000);
    expect(display.price).toBe(2.95);
    expect(display.previousClose).toBeCloseTo(2.85);
    expect(display.changePercent).toBeCloseTo((2.95 - 2.8499999046325684) / 2.8499999046325684 * 100);
  });
});
