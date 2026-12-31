import { describe, expect, it } from "vitest";
import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import { buildIRCadenceSeries } from "./irCadence";

function postsFor(dateKey: string, count: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Array.from({ length: count }, () => ({ created_at: new Date(year, month - 1, day, 12).toISOString() }));
}

function closesThrough(endDay: number, finalClose = 10): DailyPrice[] {
  return Array.from({ length: endDay }, (_, index) => ({
    date: `2025-01-${String(index + 1).padStart(2, "0")}`,
    close: index === endDay - 1 ? finalClose : 10,
    pctChange: 0,
  }));
}

describe("buildIRCadenceSeries", () => {
  it("uses inclusive calendar windows and promotes a price-confirmed saturation", () => {
    const posts = [
      ...postsFor("2025-01-21", 1),
      ...postsFor("2025-01-22", 4),
      ...postsFor("2025-01-23", 2),
    ];
    const points = buildIRCadenceSeries(posts, closesThrough(23, 12), "2025-01-23");
    const point = points[points.length - 1];

    expect(point).toMatchObject({
      posts7: 7,
      activeDays7: 3,
      maxStreak7: 3,
      dayStreak: 3,
      above20Dma: true,
      state: "SATURATION",
      threeDayStreak: true,
      saturationStart: true,
    });
  });

  it("keeps even saturated posting quiet until the full 20DMA regime confirms it", () => {
    const posts = [
      ...postsFor("2025-01-21", 1),
      ...postsFor("2025-01-22", 4),
      ...postsFor("2025-01-23", 2),
    ];
    const points = buildIRCadenceSeries(posts, closesThrough(23, 8), "2025-01-23");
    const point = points[points.length - 1];

    expect(point.posts7).toBe(7);
    expect(point.activeDays7).toBe(3);
    expect(point.above20Dma).toBe(false);
    expect(point.state).toBe("QUIET");
    expect(point.saturationStart).toBe(false);
  });

  it("does not use a posting streak as an extra state transition", () => {
    const posts = [
      ...postsFor("2025-01-21", 1),
      ...postsFor("2025-01-22", 1),
      ...postsFor("2025-01-23", 1),
    ];
    const points = buildIRCadenceSeries(posts, closesThrough(23, 12), "2025-01-23");
    const point = points[points.length - 1];

    expect(point.threeDayStreak).toBe(true);
    expect(point.state).toBe("WATCH");
  });
});
