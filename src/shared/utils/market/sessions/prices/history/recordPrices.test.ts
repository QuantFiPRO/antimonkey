import { describe, expect, it } from "vitest";
import { recordPriceHistory } from "./recordPrices";
import { closeOnOrBefore } from "./closeOnDate";

const point = (time: string, close: number, high = close, low = close) => ({ time, close, high, low, open: close, volume: 100 });

describe("date-linked stock ranges", () => {
  it("uses the range as of the recording, never a later high or low", () => {
    const bars = recordPriceHistory([point("2026-10-01", 10, 12, 8), point("2026-10-02", 11), point("2026-10-05", 100)], [], []);
    expect(closeOnOrBefore(bars, "2026-10-03")?.range52w).toEqual({ low: 8, high: 12, position: 0.75 });
    expect(closeOnOrBefore(bars, "2026-09-30")).toBeNull();
  });
  it("merges ET sessions, lets recent corrections win and adjusts split bases", () => {
    const bars = recordPriceHistory([point("2026-10-01T04:00:00Z", 20, 24, 16), point("2026-10-02", 11)],
      [point("2026-10-02T13:30:00Z", 12)], [{ date: "2026-10-02", numerator: 2, denominator: 1 }]);
    expect(bars.map(bar => [bar.date, bar.close])).toEqual([["2026-10-01", 10], ["2026-10-02", 12]]);
    expect(bars[1].range52w).toEqual({ low: 8, high: 12, position: 1 });
  });
  it("handles missing or flat history without inventing a range", () => {
    expect(recordPriceHistory([], [], [])).toEqual([]);
    expect(recordPriceHistory([point("2026-10-01", 10)], [], [])[0].range52w).toBeNull();
  });
});
