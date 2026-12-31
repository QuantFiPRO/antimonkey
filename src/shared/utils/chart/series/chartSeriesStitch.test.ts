import { describe, expect, it } from "vitest";
import { emptyChartSnapshot, selectChartWindow } from "./chartSeries";
import { bar } from "./chartSeriesTestData";
import { intradayVolumeScale, volumeOverlay } from "../indicators/chartOverlays";

describe("multi-year stitched windows", () => {
  const now = Date.parse("2026-09-20T16:00:00Z");
  const snapshot = emptyChartSnapshot("UAMY", now);
  // Yahoo's 1h tier stops ~730 days back, short of both the 2Y and 3Y window starts.
  snapshot.tiers["1h"] = [bar("2024-09-23T13:30:00Z", 20, 10), bar("2024-09-23T14:30:00Z", 21, 30), bar("2026-09-18T13:30:00Z", 30, 5)];
  snapshot.tiers["1d"] = [bar("2023-09-25T13:30:00Z", 9, 100), bar("2024-09-19T13:30:00Z", 18, 100),
    bar("2024-09-23T13:30:00Z", 99, 40), bar("2026-09-18T13:30:00Z", 99, 5)];

  it.each(["2Y", "3Y"] as const)("leads %s with daily sessions, then switches to hourly at the seam", range => {
    const window = selectChartWindow(snapshot, range, now);
    expect(window.resolution).toBe("1h");
    expect(window.seam).toBe(Date.parse("2024-09-23T13:30:00Z"));
    expect(window.bars.at(-3)!.close).toBe(20); // the seam session comes from the hourly tier, not daily
    expect(window.bars.filter(b => b.time < window.seam!).every(b => b.close < 20)).toBe(true);
    expect(window.bars.length).toBe(range === "3Y" ? 5 : 4);
  });

  it("sums post-seam hourly volume per session so the volume scale matches the daily head", () => {
    const window = selectChartWindow(snapshot, "3Y", now);
    const volume = volumeOverlay({ bars: window.bars, dailyBars: snapshot.tiers["1d"], intraday: false, seam: window.seam,
      color: "#888888", formatValue: String })!;
    expect(volume.data.map(point => point.y)).toEqual([100, 100, 40, 5]);
  });

  it("keeps typical 1D minutes visible beside a closing-auction print", () => {
    const data: { y: number; hl?: number }[] = [...Array.from({ length: 300 }, (_, i) => ({ y: 10_000 + (i % 7) * 1_000 })), { y: 2_000_000 }];
    const scale = intradayVolumeScale(data)!;
    expect(13_000 / scale.domain[1]).toBeGreaterThan(0.08); // was ~0.006 against the max-based scale
    expect(scale.barCap).toBeLessThan(100_000);
    expect(data.at(-1)!.hl).toBe(3);
  });
});
