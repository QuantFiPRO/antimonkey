import { describe,it,expect } from "vitest";
import {
bangerThresholds,
buildDayStats,
cadence,
chartSeries,
contentBreakdown,
contentType,
dayBangerThresholds,
formatCompact,
formatPct,
formatSignedPct,
isBangerDay,
isBangerPost,
keysBetween,
monthMomentum,
onThisDay,
snippet,
} from "../twitterAnalytics";
import { post,media } from "../twitterAnalyticsTestFixtures";

describe("content types and breakdown", () => {
  it("classifies article > video > image > quote > text/link", () => {
    expect(contentType(post({ day: "2026-09-08", post_type: "article", media: [media("photo")] }))).toBe("article");
    expect(contentType(post({ day: "2026-09-08", media: [media("photo"), media("video")] }))).toBe("video");
    expect(contentType(post({ day: "2026-09-08", media: [media("animated_gif")] }))).toBe("video");
    expect(contentType(post({ day: "2026-09-08", media: [media("photo")] }))).toBe("image");
    expect(contentType(post({ day: "2026-09-08", post_type: "quote" }))).toBe("quote");
    expect(contentType(post({ day: "2026-09-08", link: true }))).toBe("text");
    expect(contentType(post({ day: "2026-09-08" }))).toBe("text");
  });

  it("averages impressions and rate per type", () => {
    const rows = contentBreakdown([
      post({ day: "2026-09-08", media: [media("photo")], impressions: 1000, likes: 50 }),
      post({ day: "2026-09-08", media: [media("photo")], impressions: 3000, likes: 30 }),
      post({ day: "2026-09-08", impressions: 200, likes: 2 }),
    ]);
    const image = rows.find((r) => r.type === "image")!;
    expect(image.count).toBe(2);
    expect(image.share).toBeCloseTo(2 / 3);
    expect(image.avgImpressions).toBe(2000);
    expect(image.avgEr).toBeCloseTo(80 / 4000);
    expect(rows.find((r) => r.type === "video")!.count).toBe(0);
    expect(rows.find((r) => r.type === "video")!.avgEr).toBeNull();
  });
});

describe("cadence", () => {
  it("measures posts and active days per week over four weeks, plus the streak", () => {
    const map = buildDayStats([
      post({ day: "2026-09-09" }),
      post({ day: "2026-09-09" }),
      post({ day: "2026-09-08" }),
      post({ day: "2026-09-07" }),
      post({ day: "2026-09-05" }),
      post({ day: "2026-08-20" }),
      post({ day: "2026-08-13" }), // first day of the 28-day window: inside
      post({ day: "2026-08-12" }), // 28 days back: outside
    ]);
    const c = cadence(map, "2026-09-09");
    expect(c.postsPerWeek).toBeCloseTo(7 / 4);
    expect(c.activeDaysPerWeek).toBeCloseTo(6 / 4);
    expect(c.streak).toBe(3);
  });

  it("keeps yesterday's streak alive when today has no post yet", () => {
    const map = buildDayStats([post({ day: "2026-09-08" }), post({ day: "2026-09-07" })]);
    expect(cadence(map, "2026-09-09").streak).toBe(2);
    expect(cadence(map, "2026-09-11").streak).toBe(0);
  });
});

describe("bangers", () => {
  it("marks the top 5% by impressions or rate, only with enough posts", () => {
    const posts = Array.from({ length: 40 }, (_, i) => post({ day: "2026-09-01", impressions: (i + 1) * 100, likes: 1 }));
    // One low-impression post with an absurd rate.
    posts.push(post({ day: "2026-09-02", impressions: 50, likes: 40 }));
    const th = bangerThresholds(posts)!;
    expect(th.n).toBe(41);
    expect(isBangerPost(posts[39], th)).toBe(true); // 4000 impressions
    expect(isBangerPost(posts[20], th)).toBe(false); // middling on both axes
    expect(isBangerPost(posts[0], th)).toBe(true); // 100 impressions but the 2nd-highest rate of 41
    expect(isBangerPost(posts[40], th)).toBe(true); // 80% engagement rate
    expect(bangerThresholds(posts.slice(0, 10))).toBeNull();
    const map = buildDayStats(posts);
    const dth = dayBangerThresholds([...map.values()]);
    expect(dth).toBeNull(); // only two days
    expect(isBangerDay(map.get("2026-09-01")!, null)).toBe(false);
  });
});

describe("month momentum", () => {
  const cur = { year: 2026, month: 8, days: [...buildDayStats([post({ day: "2026-09-05", impressions: 1000, likes: 118 }), post({ day: "2026-09-20", impressions: 5000, likes: 500 })]).values()] };
  const prev = { year: 2026, month: 7, days: [...buildDayStats([post({ day: "2026-08-03", impressions: 900, likes: 100 }), post({ day: "2026-08-25", impressions: 100, likes: 5 })]).values()] };

  it("compares whole months when the month is over", () => {
    const m = monthMomentum(cur, prev, "2026-10-15")!;
    expect(m.metric).toBe("Engagement");
    expect(m.pct).toBeCloseTo((618 / 105 - 1) * 100);
    expect(m.vsLabel).toBe("Aug");
    expect(m.aligned).toBe(false);
  });

  it("aligns month-to-date against the same span of the previous month", () => {
    const m = monthMomentum(cur, prev, "2026-09-09")!;
    expect(m.aligned).toBe(true);
    expect(m.pct).toBeCloseTo(18);
  });

  it("falls back to views and to null", () => {
    const noEng = { year: 2026, month: 8, days: [...buildDayStats([post({ day: "2026-09-05", impressions: 1000 })]).values()] };
    expect(monthMomentum(noEng, prev, "2026-10-15")!.metric).toBe("Views");
    expect(monthMomentum(cur, { year: 2026, month: 7, days: [] }, "2026-10-15")).toBeNull();
  });
});

describe("onThisDay and chart series", () => {
  it("finds the best post on the same month/day in earlier years", () => {
    const map = buildDayStats([
      post({ day: "2025-10-20", impressions: 100, likes: 5 }),
      post({ day: "2025-10-20", impressions: 900, likes: 50, text: "the good one" }),
      post({ day: "2026-10-20", impressions: 1 }),
    ]);
    const hits = onThisDay(map, "2026-10-20");
    expect(hits).toHaveLength(1);
    expect(hits[0].dateKey).toBe("2025-10-20");
    expect(hits[0].best.text).toBe("the good one");
    expect(onThisDay(map, "2026-10-21")).toEqual([]);
  });

  it("emits one point per calendar day with rolling cadence and real follower points only", () => {
    const map = buildDayStats([post({ day: "2026-09-02", impressions: 100, likes: 3 }), post({ day: "2026-09-05", impressions: 300, likes: 9 })]);
    const snaps = [
      { taken_at: "2026-09-03T00:00:00.000Z", date_key: "2026-09-03", source: "lunarcrush", follower_count: 1000, following_count: null, tweet_count: null, listed_count: null },
      { taken_at: new Date(2026, 8, 3, 18).toISOString(), date_key: null, source: "x", follower_count: 1005, following_count: 10, tweet_count: 5, listed_count: 0 },
    ];
    const pts = chartSeries(map, snaps, "2026-09-01", "2026-09-07");
    expect(pts.map((p) => p.dateKey)).toEqual(keysBetween("2026-09-01", "2026-09-07"));
    expect(pts[1].impressions).toBe(100);
    expect(pts[4].engagements).toBe(9);
    expect(pts[2].followers).toBe(1005); // last snapshot of the day
    expect(pts[1].followers).toBeNull();
    expect(pts[6].cadence7).toBeCloseTo(2 / 7);
    expect(pts[0].cadence7).toBeCloseTo(0);
  });

  it("keeps an initial catalog seed in post totals but excludes it from cadence", () => {
    const map = buildDayStats([
      ...Array.from({ length: 16 }, () => post({ day: "2024-08-07" })),
      ...Array.from({ length: 3 }, () => post({ day: "2024-08-09" })),
      ...Array.from({ length: 7 }, () => post({ day: "2026-02-10" })),
    ]);
    const pts = chartSeries(map, [], "2024-08-07", "2024-08-13");

    expect(pts[0].posts).toBe(16);
    expect(pts[0].cadence7).toBe(0);
    expect(pts[2].cadence7).toBeCloseTo(3 / 7);
  });
});

describe("formatting", () => {
  it("formatCompact keeps one decimal below 100K", () => {
    expect(formatCompact(428)).toBe("428");
    expect(formatCompact(1234)).toBe("1.2K");
    expect(formatCompact(18400)).toBe("18.4K");
    expect(formatCompact(822000)).toBe("822K");
    expect(formatCompact(1240000)).toBe("1.24M");
    expect(formatCompact(12400000)).toBe("12.4M");
    expect(formatCompact(null)).toBe("N/A");
  });

  it("formats rates and signed changes", () => {
    expect(formatPct(0.031)).toBe("3.10%");
    expect(formatPct(0.049, 1)).toBe("4.9%");
    expect(formatPct(null)).toBe("N/A");
    expect(formatSignedPct(18.6)).toBe("+18.6%");
    expect(formatSignedPct(-7)).toBe("-7.0%");
    expect(formatSignedPct(null)).toBe("N/A");
  });

  it("snippets cut at a word boundary with an ellipsis", () => {
    expect(snippet("China antimony exports are collapsing again this month", 24)).toBe("China antimony exports…");
    expect(snippet("short", 24)).toBe("short");
    expect(snippet("", 24)).toBe("");
  });
});
