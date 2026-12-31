import { describe, expect, it } from "vitest";
import { dailyBarGeometry, dateAxisCandidates, intradayAxisCandidates, layoutAxisLabels } from "./chartXAxis";

describe("measured shared bottom axis", () => {
  const measure = (text: string) => text.length * 7.2;
  it("keeps every complete label inside matching six-pixel insets at narrow and wide sizes", () => {
    for (const width of [82, 120, 240, 4000]) {
      const labels = layoutAxisLabels([{ time: 1, x: 0, label: "September 30" }, { time: 2, x: width, label: "October 14" }], 0, width, measure);
      for (const label of labels) { expect(label.left).toBeGreaterThanOrEqual(6); expect(label.left + label.width).toBeLessThanOrEqual(width - 6); }
      if (width > 240) expect(labels).toHaveLength(2);
    }
  });
  it("deduplicates repeated trading dates in sparse weeks across weekends, holidays and month boundaries", () => {
    for (const dates of [["2026-10-09", "2026-10-12", "2026-10-14"], ["2026-09-04", "2026-09-08"], ["2026-09-30", "2026-10-01", "2026-10-02"]]) {
      const points = dates.flatMap(date => ["13:30", "19:55"].map(time => ({ x: Date.parse(`${date}T${time}Z`) })));
      const candidates = dateAxisCandidates(points, i => i * 120, 900);
      expect(new Set(candidates.map(t => t.label)).size).toBe(candidates.length);
      expect(candidates.filter(t => t.label === "Oct 14")).toHaveLength(dates.includes("2026-10-14") ? 1 : 0);
      expect(candidates.every(t => points.some(p => p.x === t.time))).toBe(true);
    }
  });
  it("retains dated local timestamps on axes that cross midnight", () => {
    const start = Date.parse("2026-10-13T23:00Z"), end = Date.parse("2026-10-14T14:00Z");
    const ticks = intradayAxisCandidates(start, end, t => (t - start) / (end - start) * 600, 600, "America/New_York");
    expect(ticks[0].label).toContain("Oct 13"); expect(ticks[ticks.length - 1].label).toContain("Oct 14");
  });
  it("formats exchange boundaries in local time through mismatched DST weeks", () => {
    for (const [date, open, close, london] of [["2026-03-06", "14:30", "21:00", "2:30 PM"], ["2026-03-09", "13:30", "20:00", "1:30 PM"], ["2026-03-30", "13:30", "20:00", "2:30 PM"]]) {
      const start = Date.parse(`${date}T${open}Z`), end = Date.parse(`${date}T${close}Z`);
      const ticks = (zone: string) => intradayAxisCandidates(start, end, t => t, 900, zone);
      expect(ticks("America/Chicago")[0].label).toBe("8:30 AM");
      expect(ticks("America/Chicago").at(-1)!.label).toBe("3:00 PM");
      expect(ticks("Europe/London")[0].label).toBe(london);
    }
  });
  it("retains two distinct trading dates even when a sparse week spans less than two days", () => {
    const points = ["2026-10-13T13:30Z", "2026-10-14T13:30Z"].map(x => ({ x: Date.parse(x) }));
    expect(dateAxisCandidates(points, i => i * 100, 400).map(t => t.label)).toEqual(["Oct 13", "Oct 14"]);
  });
});
describe("session histogram geometry", () => {
  it("almost fills trading-day slots while missing observations stay missing", () => {
    const bounds = new Map<string, [number, number]>([["2026-10-09", [0, 30]], ["2026-10-12", [30, 60]], ["2026-10-13", [60, 90]]]);
    const bars = dailyBarGeometry(["2026-10-09", "2026-10-13"].map(key => Date.parse(`${key}T16:00Z`)), bounds);
    expect(bars).toHaveLength(2); expect(bars[0].width).toBe(29); expect(bars[1].x).toBe(60.5);
    expect(bars[0].x + bars[0].width).toBeLessThan(bars[1].x);
  });
  it("never overlaps different days, including subpixel slots and missing non-market dates", () => {
    for (const slot of [0.2, 1, 10, 200]) {
      const bounds = new Map<string, [number, number]>([["2026-10-09", [0, slot]], ["2026-10-12", [slot, slot * 2]]]);
      const bars = dailyBarGeometry(["2026-10-09", "2026-10-10", "2026-10-12"].map(key => Date.parse(`${key}T16:00Z`)), bounds);
      expect(bars).toHaveLength(2); expect(bars[0].x + bars[0].width).toBeLessThanOrEqual(bars[1].x);
    }
  });
});
