import { describe, it, expect } from "vitest";
import { closeOnOrBefore, etDayKey, formatClose, type DailyClose } from "./closeOnDate";

// Thu 2026-09-03, Fri 09-04, (weekend + Labor Day Mon 09-07), Tue 09-08.
const BARS: DailyClose[] = [
  { date: "2026-09-03", close: 4.51 },
  { date: "2026-09-04", close: 4.62 },
  { date: "2026-09-08", close: 4.7 },
];

describe("etDayKey", () => {
  it("reads PocketBase's space-separated timestamps in ET", () => {
    expect(etDayKey("2026-09-04 12:30:21.000Z")).toBe("2026-09-04");
    // 20:14 UTC is 16:14 ET, still the same session day.
    expect(etDayKey("2026-08-11 20:14:36.000Z")).toBe("2026-08-11");
  });

  it("puts a small-hours UTC stamp on the previous ET day", () => {
    expect(etDayKey("2026-09-05 02:30:00.000Z")).toBe("2026-09-04");
    expect(etDayKey("2026-01-06T03:00:00Z")).toBe("2026-01-05");
  });

  it("passes a bare date through and blanks junk", () => {
    expect(etDayKey("2026-09-04")).toBe("2026-09-04");
    expect(etDayKey("")).toBe("");
    expect(etDayKey(undefined)).toBe("");
    expect(etDayKey("not a date")).toBe("");
  });
});

describe("closeOnOrBefore", () => {
  it("returns the close on a trading day", () => {
    expect(closeOnOrBefore(BARS, "2026-09-04")?.close).toBe(4.62);
    expect(closeOnOrBefore(BARS, "2026-09-03")?.close).toBe(4.51);
    expect(closeOnOrBefore(BARS, "2026-09-08")?.close).toBe(4.7);
  });

  it("falls back to the most recent prior close on a closed day", () => {
    expect(closeOnOrBefore(BARS, "2026-09-05")?.date).toBe("2026-09-04"); // Saturday
    expect(closeOnOrBefore(BARS, "2026-09-07")?.date).toBe("2026-09-04"); // Labor Day
  });

  it("has nothing before the series starts", () => {
    expect(closeOnOrBefore(BARS, "2026-09-02")).toBeNull();
    expect(closeOnOrBefore([], "2026-09-04")).toBeNull();
    expect(closeOnOrBefore(BARS, "")).toBeNull();
  });

  it("will not carry a close across a gap longer than a market closure", () => {
    expect(closeOnOrBefore(BARS, "2026-09-15")?.date).toBe("2026-09-08"); // 7 days
    expect(closeOnOrBefore(BARS, "2026-09-16")).toBeNull(); // 8 days: missing data
    expect(closeOnOrBefore(BARS, "2026-09-16", 30)?.date).toBe("2026-09-08");
  });

  it("skips a zero close rather than printing $0.00", () => {
    expect(closeOnOrBefore([{ date: "2026-09-04", close: 0 }], "2026-09-04")).toBeNull();
  });

  it("finds the right bar in a long series", () => {
    const long: DailyClose[] = [];
    for (let d = 1; d <= 28; d++) {
      long.push({ date: `2026-02-${String(d).padStart(2, "0")}`, close: d });
    }
    expect(closeOnOrBefore(long, "2026-02-17")?.close).toBe(17);
    expect(closeOnOrBefore(long, "2026-03-02")?.close).toBe(28);
  });
});

describe("formatClose", () => {
  it("prints dollars to the cent", () => {
    expect(formatClose(4.62)).toBe("$4.62");
    expect(formatClose(4.7)).toBe("$4.70");
    expect(formatClose(0.2649)).toBe("$0.26");
    expect(formatClose(12.3)).toBe("$12.30");
  });

  it("prints a dash when there is no close", () => {
    expect(formatClose(null)).toBe("N/A");
    expect(formatClose(undefined)).toBe("N/A");
    expect(formatClose(0)).toBe("N/A");
    expect(formatClose(Number.NaN)).toBe("N/A");
  });
});
