import { describe, it, expect } from "vitest";
import { joinedDisplay, monthsBetween, parseJoined, tenureLabel } from "./tenure";

/** Local-midnight date, the same frame `parseJoined` returns. */
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);

/** Months of tenure for a `joined` value on a given day. */
function monthsFor(joined: string, now: Date): number {
  const parsed = parseJoined(joined);
  if (!parsed) throw new Error(`unparsed: ${joined}`);
  return monthsBetween(parsed.date, now);
}

describe("parseJoined", () => {
  it("reads an exact ISO date", () => {
    expect(parseJoined("2025-11-24")).toEqual({ date: day(2025, 11, 24), exact: true });
  });

  it("reads US slash and month-name dates", () => {
    expect(parseJoined("5/4/2026")).toEqual({ date: day(2026, 5, 4), exact: true });
    expect(parseJoined("November 24, 2025")).toEqual({ date: day(2025, 11, 24), exact: true });
    expect(parseJoined("Nov 24 2025")).toEqual({ date: day(2025, 11, 24), exact: true });
    expect(parseJoined("Sept. 3, 2024")).toEqual({ date: day(2024, 9, 3), exact: true });
  });

  it("reads a month, a quarter and a bare year from their first day", () => {
    expect(parseJoined("Nov 2025")).toEqual({ date: day(2025, 11, 1), exact: false });
    expect(parseJoined("Q4 2025")).toEqual({ date: day(2025, 10, 1), exact: false });
    expect(parseJoined("Q1 2021")).toEqual({ date: day(2021, 1, 1), exact: false });
    expect(parseJoined("1968")).toEqual({ date: day(1968, 1, 1), exact: false });
  });

  it("does not read an ISO date as its bare year", () => {
    // The old parser fell through to parseInt and started this tenure on Jan 1.
    expect(parseJoined("2025-11-24")?.date.getMonth()).toBe(10);
  });

  it("rejects blanks, impossible days and unknown months", () => {
    expect(parseJoined("")).toBeNull();
    expect(parseJoined("   ")).toBeNull();
    expect(parseJoined(undefined)).toBeNull();
    expect(parseJoined("2025-02-30")).toBeNull();
    expect(parseJoined("Foo 12, 2025")).toBeNull();
    expect(parseJoined("unknown")).toBeNull();
  });
});

describe("monthsBetween", () => {
  it("counts a month once its day comes round", () => {
    expect(monthsBetween(day(2025, 11, 24), day(2026, 9, 23))).toBe(9);
    expect(monthsBetween(day(2025, 11, 24), day(2026, 9, 24))).toBe(10);
  });

  it("is zero inside the first month and negative before the start", () => {
    expect(monthsBetween(day(2026, 9, 1), day(2026, 9, 18))).toBe(0);
    expect(monthsBetween(day(2026, 8, 20), day(2026, 9, 18))).toBe(0);
    expect(monthsBetween(day(2026, 10, 1), day(2026, 9, 18))).toBe(-1);
  });
});

describe("tenureLabel", () => {
  it("shows months under a year and whole years from a year on", () => {
    expect(tenureLabel(-1)).toBe("<1M");
    expect(tenureLabel(0)).toBe("<1M");
    expect(tenureLabel(1)).toBe("1M");
    expect(tenureLabel(10)).toBe("10M");
    expect(tenureLabel(11)).toBe("11M");
    expect(tenureLabel(12)).toBe("1Y");
    expect(tenureLabel(47)).toBe("3Y");
    expect(tenureLabel(700)).toBe("58Y");
  });

  it("labels the corrected board appointments on 2026-09-18", () => {
    const today = day(2026, 9, 18);
    // Jon R. Marinelli: appointed 2025-11-24 (stored as "Q4 2025" until corrected).
    expect(tenureLabel(monthsFor("2025-11-24", today))).toBe("9M");
    expect(tenureLabel(monthsFor("Q4 2025", today))).toBe("11M");
    // Shawn P. Winkler: appointed 2026-05-04 (stored as "Q2 2026" until corrected).
    expect(tenureLabel(monthsFor("2026-05-04", today))).toBe("4M");
    expect(tenureLabel(monthsFor("Q2 2026", today))).toBe("5M");
    // Longer tenures stay in years.
    expect(tenureLabel(monthsFor("Q3 2025", today))).toBe("1Y");
    expect(tenureLabel(monthsFor("Q4 2022", today))).toBe("3Y");
  });
});

describe("joinedDisplay", () => {
  it("normalizes exact dates and leaves the rest as stored", () => {
    expect(joinedDisplay("November 24, 2025")).toBe("2025-11-24");
    expect(joinedDisplay("5/4/2026")).toBe("2026-05-04");
    expect(joinedDisplay("2025-11-24")).toBe("2025-11-24");
    expect(joinedDisplay(" Q4 2025 ")).toBe("Q4 2025");
    expect(joinedDisplay("1968")).toBe("1968");
    expect(joinedDisplay("")).toBe("");
  });
});
