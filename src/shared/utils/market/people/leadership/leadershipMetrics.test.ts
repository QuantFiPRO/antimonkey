import { describe, expect, it } from "vitest";
import { compensationLabel, latestCompensationFor, stockChangeSinceJoined, type ExecutiveCompensationRecord } from "./leadershipMetrics";

const pay = (exec_name: string, fiscal_year: number, total: number | null, overrides = {}): ExecutiveCompensationRecord => ({
  id: `${exec_name}:${fiscal_year}`, symbol: "UAMY", exec_name, fiscal_year, total,
  source_filing_date: "2026-04-20", source_url: "https://www.sec.gov/Archives/proxy.htm", ...overrides,
});
const bars = [{ date: "2025-09-30", close: 2 }, { date: "2025-10-01", close: 4 }, { date: "2026-10-23", close: 6 }];

describe("leadership compensation", () => {
  it("takes each person's latest fiscal year, including older coverage", () => {
    const records = [pay("Gary C. Evans", 2024, 652084), pay("Gary C. Evans", 2025, 5038488), pay("John C. Gustavsen", 2024, 428643)];
    expect(compensationLabel(latestCompensationFor("Gary C Evans", records))).toBe("$5,038,488");
    expect(latestCompensationFor("John Gustavsen", records)?.fiscal_year).toBe(2024);
    expect(records[0].fiscal_year).toBe(2024);
  });
  it("matches only full names and explicit aliases, within UAMY", () => {
    const records = [pay("Richard R. Isaak", 2025, 1475115), pay("Gary C. Evans", 2025, 1, { symbol: "OTHER" })];
    expect(latestCompensationFor("Rick Isaak", records)?.total).toBe(1475115);
    for (const name of ["Another Isaak", "Gary C Evans", "Jack Keane"]) expect(latestCompensationFor(name, records)).toBeNull();
  });
  it("breaks fiscal-year ties with the latest filing and distinguishes zero from absent", () => {
    expect(latestCompensationFor("A Person", [pay("A Person", 2025, 1), pay("A Person", 2025, 2, { source_filing_date: "2026-05-01" })])?.total).toBe(2);
    expect(compensationLabel(pay("A Person", 2025, 0))).toBe("$0");
    for (const total of [null, NaN, -1]) expect(compensationLabel(pay("A Person", 2025, total))).toBe("Not available");
    expect(compensationLabel(null)).toBe("Not available");
  });
});

describe("stock change since recorded appointment", () => {
  it("uses the recorded date's close and most recent available close", () => {
    expect(stockChangeSinceJoined(bars, "2025-10-01", "2026-10-26")).toMatchObject({ percent: 50, approximate: false, liveQuote: false });
    expect(stockChangeSinceJoined(bars, "2025-10-04", "2026-10-26")?.baseline.date).toBe("2025-10-01");
  });
  it("marks partial dates as approximate and uses their first calendar day", () => {
    expect(stockChangeSinceJoined(bars, "Q4 2025", "2026-10-26")).toMatchObject({ percent: 50, approximate: true });
    expect(stockChangeSinceJoined(bars, "Oct 2025", "2026-10-26")?.baseline.date).toBe("2025-10-01");
  });
  it("uses a dated current UAMY quote and ignores stale or other-symbol quotes", () => {
    const quote = { symbol: "UAMY", price: 8, timestamp: Date.parse("2026-10-26T16:00:00Z") };
    expect(stockChangeSinceJoined(bars, "2025-10-01", "2026-10-26", quote)).toMatchObject({ percent: 100, liveQuote: true });
    expect(stockChangeSinceJoined(bars, "2025-10-01", "2026-10-26", { ...quote, symbol: "AAPL" })?.percent).toBe(50);
    expect(stockChangeSinceJoined(bars, "2025-10-01", "2026-10-26", { ...quote, timestamp: undefined })?.percent).toBe(50);
  });
  it("reports missing data rather than crossing gaps or future appointments", () => {
    for (const joined of ["", "unknown", "1968", "2025-10-20", "2027-01-01"]) expect(stockChangeSinceJoined(bars, joined, "2026-10-26")).toBeNull();
    expect(stockChangeSinceJoined(bars, "2025-10-01", "2026-11-10")).toBeNull();
    expect(stockChangeSinceJoined([], "2025-10-01", "2026-10-26")).toBeNull();
  });
});
