import { describe, expect, it } from "vitest";
import type { TwitterPost, TwitterSnapshot } from "../../../../../../desktop/api/twitter/twitter";
import { buildTwitterAnalyticsCsv } from "./twitterAnalyticsCsv";

function post(overrides: Partial<TwitterPost> = {}): TwitterPost {
  return {
    id: "1", text: "hello, \"world\"", full_text: null, created_at: "2026-09-14T15:00:00Z", post_type: "post",
    conversation_id: null, url: "https://x.com/example/status/1", has_media: false, media: [], quoted_post_id: null,
    quoted: null, entities: null, link_url: null, link_display: null, link_title: null, link_description: null,
    link_image_url: null, article_title: null, article_url: null,
    metrics: { impression_count: 100, like_count: 5, retweet_count: 2, reply_count: 1, quote_count: 1, bookmark_count: 1 },
    lang: "en", deleted: false, first_synced_at: "2026-09-14T15:01:00Z", last_updated_at: "2026-09-14T15:01:00Z",
    ...overrides,
  };
}

describe("buildTwitterAnalyticsCsv", () => {
  it("exports post, daily, price and follower fields and retains price-only sessions", () => {
    const snapshots: TwitterSnapshot[] = [{
      taken_at: "2026-09-14T20:00:00Z", date_key: "2026-09-14", source: "x", follower_count: 5015,
      following_count: 135, tweet_count: 800, listed_count: 12,
    }];
    const csv = buildTwitterAnalyticsCsv({
      account: "NYSE_UAMY",
      posts: [post()],
      prices: new Map([
        ["2026-09-12", { date: "2026-09-12", close: 5.25, pctChange: 1.5 }],
        ["2026-09-14", { date: "2026-09-14", close: 5.51, pctChange: 3.18 }],
      ]),
      snapshots,
    });
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("day_engagement_rate,uamy_close,uamy_pct_change,followers");
    expect(lines[1]).toContain("market");
    expect(lines[2]).toContain('"hello, ""world"""');
    expect(lines[2]).toContain("5.51,3.18,5015,135");
  });
});

