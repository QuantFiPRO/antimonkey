import { describe, it, expect } from "vitest";
import {
  scaledDimensions,
  timelineDateKey,
  timelineDateString,
  timelineTimeValue,
} from "./calendarDate";

describe("timelineDateString", () => {
  it("defaults a blank time to noon UTC", () => {
    expect(timelineDateString("2026-08-13")).toBe("2026-08-13 12:00:00.000Z");
    expect(timelineDateString("2026-08-13", "")).toBe("2026-08-13 12:00:00.000Z");
    expect(timelineDateString("2026-08-13", "   ")).toBe("2026-08-13 12:00:00.000Z");
  });

  it("stores a supplied time literally", () => {
    expect(timelineDateString("2026-08-13", "14:30")).toBe("2026-08-13 14:30:00.000Z");
    expect(timelineDateString("2026-08-13", "09:05")).toBe("2026-08-13 09:05:00.000Z");
  });

  it("falls back to noon for malformed input", () => {
    expect(timelineDateString("2026-08-13", "9am")).toBe("2026-08-13 12:00:00.000Z");
    expect(timelineDateString("2026-08-13", "25:00")).toBe("2026-08-13 12:00:00.000Z");
    expect(timelineDateString("2026-08-13", "12:60")).toBe("2026-08-13 12:00:00.000Z");
  });

  // The regression guard: Calendar buckets by the UTC substring, so every hour
  // of the day must still resolve to the day the user clicked.
  it("never rolls onto an adjacent day, at any hour", () => {
    for (let h = 0; h < 24; h++) {
      const stored = timelineDateString("2026-08-13", `${String(h).padStart(2, "0")}:00`);
      expect(stored.substring(0, 10)).toBe("2026-08-13");
      expect(timelineDateKey(stored)).toBe("2026-08-13");
    }
  });
});

describe("timelineTimeValue", () => {
  it("round-trips a supplied time", () => {
    expect(timelineTimeValue("2026-08-13 14:30:00.000Z")).toBe("14:30");
  });

  it("treats noon as unset so a blank field stays blank", () => {
    expect(timelineTimeValue("2026-08-13 12:00:00.000Z")).toBe("");
  });

  it("tolerates the ISO T separator and junk", () => {
    expect(timelineTimeValue("2026-08-13T08:15:00.000Z")).toBe("08:15");
    expect(timelineTimeValue("")).toBe("");
  });
});

describe("scaledDimensions", () => {
  it("caps the long edge and preserves aspect ratio", () => {
    expect(scaledDimensions(2800, 1400, 1400)).toEqual({ width: 1400, height: 700 });
    expect(scaledDimensions(1000, 4000, 1400)).toEqual({ width: 350, height: 1400 });
    expect(scaledDimensions(3000, 3000, 1400)).toEqual({ width: 1400, height: 1400 });
  });

  it("never upscales", () => {
    expect(scaledDimensions(800, 600, 1400)).toEqual({ width: 800, height: 600 });
    expect(scaledDimensions(1400, 900, 1400)).toEqual({ width: 1400, height: 900 });
  });
});
