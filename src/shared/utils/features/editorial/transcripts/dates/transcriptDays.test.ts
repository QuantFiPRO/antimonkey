import { describe, expect, it } from "vitest";
import { currentTranscriptDay, transcriptDateLabel, transcriptDaysAgo } from "./transcriptDays";

describe("transcript calendar age", () => {
  it("counts calendar days, including the same day and literal date-only records", () => {
    expect(transcriptDaysAgo("2026-10-10", "2026-10-12")).toBe(2);
    expect(transcriptDaysAgo("2026-10-12T04:00:00Z", "2026-10-12")).toBe(0);
    expect(transcriptDateLabel("2026-10-10")).toBe("Oct 10, 2026");
  });
  it("uses ET for the visible date and age on either side of midnight", () => {
    expect(currentTranscriptDay(new Date("2026-10-12T03:59:59Z"))).toBe("2026-10-11");
    expect(currentTranscriptDay(new Date("2026-10-12T04:00:00Z"))).toBe("2026-10-12");
    expect(transcriptDaysAgo("2026-10-10 03:30:00.000Z", "2026-10-12")).toBe(3);
    expect(transcriptDateLabel("2026-10-10 03:30:00.000Z")).toBe("Oct 9, 2026");
  });
  it("counts one day across both 23-hour and 25-hour DST days", () => {
    expect(transcriptDaysAgo("2026-03-08T05:00:00Z", currentTranscriptDay(new Date("2026-03-09T04:00:00Z")))).toBe(1);
    expect(transcriptDaysAgo("2026-11-01T04:00:00Z", currentTranscriptDay(new Date("2026-11-02T05:00:00Z")))).toBe(1);
  });
  it("does not turn missing/invalid dates into zero or discard future dates", () => {
    for (const date of ["", "invalid", "2026-02-30"]) expect(transcriptDaysAgo(date, "2026-10-12")).toBeNull();
    expect(transcriptDaysAgo("2026-10-13", "2026-10-12")).toBe(-1);
    expect(transcriptDaysAgo("2026-10-10", "invalid")).toBeNull();
  });
});
