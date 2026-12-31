import { post } from "./twitterAnalyticsTestFixtures";
import { describe,it,expect } from "vitest";
import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import {
buildDayStats,
dayContext,
deltaPct,
engagementRate,
keysBetween,
kpis30,
ordinal,
percentileRank,
postMetrics,
rangeStart,
shiftKey,
sumDays,
trailingAverages,
windowSummary,
} from "./twitterAnalytics";







/** Builds a post published at `hour` local time on `day` (so local bucketing is exact). */


describe("postMetrics / engagementRate", () => {
  it("sums every engagement type and divides by impressions", () => {
    const p = post({ day: "2026-09-08", impressions: 84200, likes: 1800, reposts: 214, replies: 163, quotes: 31, bookmarks: 402 });
    const m = postMetrics(p);
    expect(m.engagements).toBe(2610);
    expect(m.er).toBeCloseTo(0.031, 4);
    expect(engagementRate(0, 0)).toBeNull();
    expect(engagementRate(5, 0)).toBeNull();
    expect(engagementRate(3, 100)).toBeCloseTo(0.03);
  });

  it("treats missing metrics as zero and a null rate", () => {
    const m = postMetrics(post({ day: "2026-09-08", noMetrics: true }));
    expect(m).toEqual({ impressions: 0, likes: 0, reposts: 0, replies: 0, quotes: 0, bookmarks: 0, engagements: 0, er: null });
  });
});

describe("buildDayStats / sumDays", () => {
  const a = post({ day: "2026-09-08", hour: 9, impressions: 1000, likes: 50, reposts: 5, replies: 4, quotes: 1, bookmarks: 10, text: "A: best by engagements" });
  const b = post({ day: "2026-09-08", hour: 13, impressions: 3000, likes: 20, reposts: 1, replies: 1, quotes: 0, bookmarks: 2, text: "B: most impressions" });
  const c = post({ day: "2026-09-08", hour: 20, impressions: 100, likes: 9, reposts: 0, replies: 0, quotes: 0, bookmarks: 1, text: "C: highest rate" });
  const other = post({ day: "2026-09-10", impressions: 10, likes: 1 });

  it("buckets by local day and aggregates the day", () => {
    const map = buildDayStats([b, other, c, a]);
    expect([...map.keys()].sort()).toEqual(["2026-09-08", "2026-09-10"]);
    const day = map.get("2026-09-08")!;
    expect(day.count).toBe(3);
    expect(day.posts.map((p) => p.text[0])).toEqual(["A", "B", "C"]);
    expect(day.impressions).toBe(4100);
    expect(day.likes).toBe(79);
    expect(day.engagements).toBe(70 + 24 + 10);
    expect(day.er).toBeCloseTo(104 / 4100, 6);
    expect(day.best).toBe(a);
    expect(day.worst).toBe(c);
    expect(day.bestEr).toBe(c);
  });

  it("sums days and counts active days", () => {
    const map = buildDayStats([a, b, c, other]);
    const t = sumDays([...map.values()]);
    expect(t.posts).toBe(4);
    expect(t.activeDays).toBe(2);
    expect(t.impressions).toBe(4110);
    expect(t.er).toBeCloseTo(105 / 4110, 6);
    expect(sumDays([]).er).toBeNull();
  });
});

describe("date key helpers", () => {
  it("shifts keys across month and year ends", () => {
    expect(shiftKey("2026-09-01", -1)).toBe("2026-08-31");
    expect(shiftKey("2025-12-31", 1)).toBe("2026-01-01");
    expect(shiftKey("2026-03-10", -30)).toBe("2026-02-08");
  });

  it("lists inclusive ranges", () => {
    expect(keysBetween("2026-08-30", "2026-09-02")).toEqual(["2026-08-30", "2026-08-31", "2026-09-01", "2026-09-02"]);
    expect(keysBetween("2026-09-02", "2026-09-01")).toEqual([]);
  });

  it("rangeStart clamps ALL to the first stored day", () => {
    expect(rangeStart("2026-09-09", "30D", "2025-10-11")).toBe("2026-08-11");
    expect(rangeStart("2026-09-09", "90D", "2025-10-11")).toBe("2026-06-12");
    expect(rangeStart("2026-09-09", "6M", "2025-10-11")).toBe("2026-03-09");
    expect(rangeStart("2026-09-09", "1Y", "2025-10-11")).toBe("2025-10-11");
    expect(rangeStart("2026-09-09", "ALL", "2025-10-11")).toBe("2025-10-11");
  });
});

describe("windows, deltas and KPIs", () => {
  const posts = [
    post({ day: "2026-09-09", impressions: 500, likes: 10 }),
    post({ day: "2026-09-01", impressions: 1500, likes: 30, reposts: 10 }),
    post({ day: "2026-08-11", impressions: 1000, likes: 20 }), // first day of the current 30D window
    post({ day: "2026-08-10", impressions: 4000, likes: 100 }), // last day of the previous window
    post({ day: "2026-07-12", impressions: 1000, likes: 5 }), // first day of the previous window
    post({ day: "2026-07-11", impressions: 99999, likes: 999 }), // outside both
  ];
  const map = buildDayStats(posts);

  it("windowSummary covers exactly n days ending on the end key", () => {
    const w = windowSummary(map, "2026-09-09", 30);
    expect(w.startKey).toBe("2026-08-11");
    expect(w.posts).toBe(3);
    expect(w.impressions).toBe(3000);
    const prev = windowSummary(map, "2026-08-10", 30);
    expect(prev.startKey).toBe("2026-07-12");
    expect(prev.posts).toBe(2);
  });

  it("deltaPct is null without a previous baseline", () => {
    expect(deltaPct(120, 100)).toBeCloseTo(20);
    expect(deltaPct(80, 100)).toBeCloseTo(-20);
    expect(deltaPct(5, 0)).toBeNull();
    expect(deltaPct(null, 100)).toBeNull();
  });

  it("kpis30 compares the current 30 days with the preceding 30", () => {
    const k = kpis30(map, "2026-09-09");
    expect(k.posts).toBe(3);
    expect(k.impressions).toBe(3000);
    expect(k.engagements).toBe(70);
    expect(k.avgImpressionsPerPost).toBeCloseTo(1000);
    expect(k.er).toBeCloseTo(70 / 3000);
    // previous window: Jul 12 .. Aug 10 = 4000 + 1000 impressions, 2 posts, 100+5 likes
    expect(k.previous.impressions).toBe(5000);
    expect(k.previous.posts).toBe(2);
    expect(k.deltas.impressions).toBeCloseTo(-40);
    expect(k.deltas.posts).toBeCloseTo(50);
    expect(k.deltas.erPts).toBeCloseTo((70 / 3000 - 105 / 5000) * 100);
  });
});

describe("trailing averages, percentiles and day context", () => {
  it("averages over active days strictly before the day", () => {
    const map = buildDayStats([
      post({ day: "2026-09-08", impressions: 100, likes: 10 }),
      post({ day: "2026-09-07", impressions: 300, likes: 30 }),
      post({ day: "2026-09-06", impressions: 500, likes: 20 }),
      post({ day: "2026-09-05", impressions: 700, likes: 40 }),
      post({ day: "2026-08-08", impressions: 9999, likes: 999 }), // 31 days back: excluded
    ]);
    const t = trailingAverages(map, "2026-09-08", 30)!;
    expect(t.activeDays).toBe(3);
    expect(t.impressions).toBeCloseTo(500);
    expect(t.likes).toBeCloseTo(30);
    expect(trailingAverages(map, "2026-09-06", 30)).toBeNull(); // only one active day before it
  });

  it("percentileRank uses the mean-rank convention", () => {
    expect(percentileRank([1, 2, 3, 4, 5], 5)).toBe(90);
    expect(percentileRank([1, 2, 3, 4, 5], 1)).toBe(10);
    expect(percentileRank([1, 2, 3, 4, 5], 3)).toBe(50);
    expect(percentileRank([2, 2, 2], 2)).toBe(50);
    expect(percentileRank([], 2)).toBeNull();
    expect(ordinal(1)).toBe("1st");
    expect(ordinal(22)).toBe("22nd");
    expect(ordinal(13)).toBe("13th");
    expect(ordinal(93)).toBe("93rd");
  });

  it("dayContext needs five active days and ranks the day among them", () => {
    const days = ["2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04", "2026-09-08"];
    const posts = days.flatMap((day, i) => Array.from({ length: i + 1 }, () => post({ day, impressions: 100 * (i + 1), likes: i + 1 })));
    const map = buildDayStats(posts);
    const prices = new Map<string, DailyPrice>([
      ["2026-09-01", { date: "2026-09-01", close: 5, pctChange: 1 }],
      ["2026-09-02", { date: "2026-09-02", close: 5, pctChange: -2 }],
      ["2026-09-03", { date: "2026-09-03", close: 5, pctChange: 0.5 }],
      ["2026-09-04", { date: "2026-09-04", close: 5, pctChange: -4.6 }],
      ["2026-09-08", { date: "2026-09-08", close: 5, pctChange: 4.62 }],
    ]);
    const ctx = dayContext(map, prices, "2026-09-08", 30)!;
    expect(ctx.activeDays).toBe(5);
    expect(ctx.postingVolume).toBe(90);
    expect(ctx.views).toBe(90);
    expect(ctx.likes).toBe(90);
    expect(ctx.uamyMove).toBe(90); // |4.62| is the largest of the five moves
    expect(dayContext(map, prices, "2026-09-04", 30)).toBeNull();
  });
});
