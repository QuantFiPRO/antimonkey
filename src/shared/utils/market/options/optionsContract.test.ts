import { describe, expect, it } from "vitest";
import {
  contractLabel,
  etBucketLabel,
  etClock,
  etStamp,
  formatContract,
  formatExpiry,
  formatStrike,
  parseOccSymbol,
} from "./optionsContract";

describe("parseOccSymbol", () => {
  it("splits a Polygon-prefixed UAMY symbol", () => {
    expect(parseOccSymbol("O:UAMY280121C00005000")).toEqual({
      root: "UAMY",
      expiration: "2028-01-21",
      right: "call",
      strike: 5,
    });
  });

  it("accepts the bare OCC form and reads puts", () => {
    expect(parseOccSymbol("UAMY260918P00007500")).toEqual({
      root: "UAMY",
      expiration: "2026-09-18",
      right: "put",
      strike: 7.5,
    });
  });

  it("keeps sub-dollar strikes exact", () => {
    expect(parseOccSymbol("O:UAMY261218C00000500")?.strike).toBe(0.5);
  });

  it("returns null rather than guessing at junk", () => {
    expect(parseOccSymbol("not-a-contract")).toBeNull();
    expect(parseOccSymbol("O:UAMY281321C00005000")).toBeNull(); // month 13
  });
});

describe("formatting", () => {
  it("keeps whole strikes whole", () => {
    expect(formatStrike(5)).toBe("$5");
    expect(formatStrike(7.5)).toBe("$7.50");
  });

  it("writes expiries the way the rest of the app writes dates", () => {
    expect(formatExpiry("2028-01-21")).toBe("Jan 21 '28");
    expect(formatExpiry("2026-09-05")).toBe("Sep 5 '26");
  });

  it("passes a non-date straight through", () => {
    expect(formatExpiry("whenever")).toBe("whenever");
  });

  it("builds the page's contract label", () => {
    expect(formatContract("2028-01-21", 5, "call")).toBe("Jan 21 '28 $5 C");
    expect(formatContract("2026-09-18", 7.5, "put")).toBe("Sep 18 '26 $7.50 P");
  });
});

describe("contractLabel", () => {
  it("turns a raw OCC symbol into something readable", () => {
    expect(contractLabel("O:UAMY280121C00005000")).toBe("Jan 21 '28 $5 C");
  });

  it("falls back to the symbol without its prefix", () => {
    expect(contractLabel("O:WEIRD")).toBe("WEIRD");
  });
});

describe("etClock", () => {
  it("renders a 12-hour Eastern clock with seconds and AM/PM", () => {
    // 2026-09-17T18:32:07Z is 2:32:07 PM in New York (EDT, UTC-4).
    expect(etClock("2026-09-17T18:32:07Z")).toBe("2:32:07 PM");
  });

  it("holds the format across the DST boundary", () => {
    // 2026-01-15T18:32:07Z is 1:32:07 PM in New York (EST, UTC-5).
    expect(etClock("2026-01-15T18:32:07Z")).toBe("1:32:07 PM");
  });

  it("returns a dash for an unparseable time rather than NaN", () => {
    expect(etClock("nope")).toBe("N/A");
  });
});

describe("etStamp", () => {
  it("is the clock alone inside one session", () => {
    expect(etStamp("2026-09-17T18:32:07Z")).toBe("2:32:07 PM");
  });

  it("gains a date qualifier when a window spans sessions", () => {
    expect(etStamp("2026-09-17T18:32:07Z", true)).toBe("09/17 2:32:07 PM");
  });
});

describe("etBucketLabel", () => {
  const DAY = 86_400_000;

  it("labels an intraday bucket with the ET clock, no seconds", () => {
    expect(etBucketLabel(Date.parse("2026-09-17T18:30:00Z"), 5 * 60_000)).toBe("2:30 PM");
  });

  it("names a UTC-aligned day bucket by the ET session it holds", () => {
    // The bucket starts at 00:00Z on the 17th, which is 20:00 ET on the 16th.
    // It holds the ET session of the 17th, so that is what it must say.
    expect(etBucketLabel(Date.parse("2026-09-17T00:00:00Z"), DAY)).toBe("Sep 17");
  });

  it("still names the right day in winter, when the offset is an hour larger", () => {
    expect(etBucketLabel(Date.parse("2026-01-15T00:00:00Z"), DAY)).toBe("Jan 15");
  });

  it("returns a dash rather than an invalid date", () => {
    expect(etBucketLabel(Number.NaN, DAY)).toBe("N/A");
  });
});
