import { describe, expect, it } from "vitest";
import { publicEarnings } from "./publicEarnings";

const now = new Date(2026, 9, 2, 22);
describe("published calendar earnings", () => {
  it("selects the next actual published earnings event and preserves its literal calendar date", () => {
    expect(publicEarnings([
      { event: "Old earnings", type: "event", date: "2026-08-11 00:00:00.000Z" },
      { event: "Q4 earnings", type: "event", date: "2027-03-19 00:00:00.000Z" },
      { event: "News release", type: "news", date: "2026-10-03 12:00:00.000Z" },
      { event: "Q3 earnings", type: "event", date: "2026-11-16 00:00:00.000Z" },
    ], now)).toEqual({ dte: "45 DTE", date: "Nov 16, 2026" });
  });
  it("shows TODAY for the event day and never invents a date without an approved event", () => {
    expect(publicEarnings([{ event: "Results", type: "earnings", date: "2026-10-02 12:00:00.000Z" }], now))
      .toEqual({ dte: "TODAY", date: "Oct 2, 2026" });
    expect(publicEarnings([], now)).toBeNull();
    expect(publicEarnings([{ event: "Earnings", type: "event", date: "2027-02-30" }], now)).toBeNull();
  });
});
