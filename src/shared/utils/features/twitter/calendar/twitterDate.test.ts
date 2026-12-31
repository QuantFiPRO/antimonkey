import { describe, it, expect } from "vitest";
import {
  ageLabel,
  displayText,
  formatCount,
  localDateKey,
  monthRange,
  postKind,
  previewText,
  syncTimeLabel,
  textSegments,
} from "./twitterDate";

describe("ageLabel", () => {
  it("rounds down to the coarsest useful unit", () => {
    expect(ageLabel(45 * 60)).toBe("45m");
    expect(ageLabel(30)).toBe("1m");
    expect(ageLabel(31 * 3600)).toBe("31h");
    expect(ageLabel(52 * 3600)).toBe("2d 4h");
    expect(ageLabel(72 * 3600)).toBe("3d");
    expect(ageLabel(null)).toBe("");
    expect(ageLabel(-5)).toBe("");
  });
});

describe("localDateKey", () => {
  it("buckets by the machine's local day, not the UTC day", () => {
    const iso = "2026-09-01T02:30:00.000Z";
    const d = new Date(iso);
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    expect(localDateKey(iso)).toBe(expected);
  });

  it("is blank for garbage", () => {
    expect(localDateKey("")).toBe("");
    expect(localDateKey("not a date")).toBe("");
  });
});

describe("monthRange", () => {
  const now = new Date(2026, 8, 9); // Sep 2026

  it("spans the earliest post month through the current month", () => {
    expect(monthRange(["2025-11-03", "2026-02-14", "2026-07-01"], now)).toEqual({
      start: { year: 2025, month: 10 },
      end: { year: 2026, month: 8 },
    });
  });

  it("falls back to the current month alone with no posts", () => {
    expect(monthRange([], now)).toEqual({ start: { year: 2026, month: 8 }, end: { year: 2026, month: 8 } });
  });

  it("never ends before a post that is somehow in the future", () => {
    expect(monthRange(["2026-12-25"], now).end).toEqual({ year: 2026, month: 11 });
  });

  it("ignores malformed keys", () => {
    expect(monthRange(["", "junk", "2026-08-01"], now).start).toEqual({ year: 2026, month: 7 });
  });
});

describe("postKind", () => {
  const base = { post_type: "post" as const, media: [], link_url: null, link_image_url: null };
  const photo = { media_key: "3_1", post_id: "1", position: 0, type: "photo", url: "https://pbs.twimg.com/media/a.jpg", preview_image_url: null, width: 1, height: 1, duration_ms: null, alt_text: null, best_video_url: null, best_video_content_type: null, cached_file: null };

  it("ranks article, then video, gif, photo, quote, link, text", () => {
    expect(postKind({ ...base, post_type: "article", media: [photo] })).toBe("article");
    expect(postKind({ ...base, media: [photo, { ...photo, type: "video" }] })).toBe("video");
    expect(postKind({ ...base, media: [{ ...photo, type: "animated_gif" }] })).toBe("gif");
    expect(postKind({ ...base, media: [photo] })).toBe("photo");
    expect(postKind({ ...base, post_type: "quote" })).toBe("quote");
    expect(postKind({ ...base, link_url: "https://example.com" })).toBe("link");
    expect(postKind(base)).toBe("text");
  });
});

describe("textSegments / previewText", () => {
  const entities = {
    urls: [
      { url: "https://t.co/media1", expanded_url: "https://twitter.com/u/status/1/photo/1", media_key: "3_1" },
      { url: "https://t.co/link1", expanded_url: "https://example.com/post?x=1", display_url: "example.com/post" },
    ],
  };

  it("drops media links and resolves real links", () => {
    const segs = textSegments("Chart of the day https://t.co/link1 https://t.co/media1", entities);
    expect(segs).toEqual([
      { kind: "text", text: "Chart of the day " },
      { kind: "link", href: "https://example.com/post?x=1", label: "example.com/post" },
    ]);
    expect(previewText({ text: "Chart of the day https://t.co/link1 https://t.co/media1", full_text: null, entities })).toBe(
      "Chart of the day example.com/post",
    );
  });

  it("keeps unknown t.co links as links", () => {
    const segs = textSegments("see https://t.co/zzz now", null);
    expect(segs[1]).toEqual({ kind: "link", href: "https://t.co/zzz", label: "t.co/zzz" });
    expect(segs[2]).toEqual({ kind: "text", text: " now" });
  });

  it("prefers the long-form body", () => {
    expect(displayText({ text: "short… https://t.co/x", full_text: "the whole thing" })).toBe("the whole thing");
    expect(displayText({ text: "short", full_text: "   " })).toBe("short");
  });
});

describe("labels", () => {
  it("formats counts compactly", () => {
    expect(formatCount(950)).toBe("950");
    expect(formatCount(1_234)).toBe("1.2K");
    expect(formatCount(48_000)).toBe("48K");
    expect(formatCount(2_500_000)).toBe("2.5M");
    expect(formatCount(null)).toBe("");
  });

  it("shows only the time for a same-day sync stamp", () => {
    const now = new Date(2026, 8, 9, 21, 0);
    const today = new Date(2026, 8, 9, 20, 42).toISOString();
    const yesterday = new Date(2026, 8, 8, 20, 42).toISOString();
    expect(syncTimeLabel(today, now)).toBe("8:42 PM");
    expect(syncTimeLabel(yesterday, now)).toBe("Sep 8 8:42 PM");
  });
});
