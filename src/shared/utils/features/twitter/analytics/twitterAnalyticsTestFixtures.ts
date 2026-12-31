import type { TwitterMedia,TwitterPost } from "../../../../../desktop/api/twitter/twitter";

let seq = 0;

export function media(type: string): TwitterMedia {
  return {
    media_key: `m${++seq}`,
    post_id: "p",
    position: 0,
    type,
    url: type === "photo" ? "https://pbs.twimg.com/media/a.jpg" : null,
    preview_image_url: type === "photo" ? null : "https://pbs.twimg.com/poster.jpg",
    width: 1,
    height: 1,
    duration_ms: null,
    alt_text: null,
    best_video_url: type === "photo" ? null : "https://video.twimg.com/a.mp4",
    best_video_content_type: null,
    cached_file: null,
  };
}

interface Opts {
  day: string; // local "YYYY-MM-DD"
  hour?: number;
  impressions?: number;
  likes?: number;
  reposts?: number;
  replies?: number;
  quotes?: number;
  bookmarks?: number;
  text?: string;
  post_type?: TwitterPost["post_type"];
  media?: TwitterMedia[];
  link?: boolean;
  noMetrics?: boolean;
}

export function post(o: Opts): TwitterPost {
  const [y, m, d] = o.day.split("-").map(Number);
  const created = new Date(y, m - 1, d, o.hour ?? 12, 0, 0);
  const id = String(++seq);
  return {
    id,
    text: o.text ?? `post ${id}`,
    full_text: null,
    created_at: created.toISOString(),
    post_type: o.post_type ?? "post",
    conversation_id: id,
    url: `https://x.com/u/status/${id}`,
    has_media: Boolean(o.media?.length),
    media: o.media ?? [],
    quoted_post_id: null,
    quoted: null,
    entities: null,
    link_url: o.link ? "https://example.com" : null,
    link_display: null,
    link_title: null,
    link_description: null,
    link_image_url: null,
    article_title: o.post_type === "article" ? "Deep dive" : null,
    article_url: null,
    metrics: o.noMetrics
      ? null
      : {
          impression_count: o.impressions ?? 0,
          like_count: o.likes ?? 0,
          retweet_count: o.reposts ?? 0,
          reply_count: o.replies ?? 0,
          quote_count: o.quotes ?? 0,
          bookmark_count: o.bookmarks ?? 0,
        },
    lang: "en",
    deleted: false,
    first_synced_at: "2026-09-09T19:17:10.000Z",
    last_updated_at: "2026-09-09T19:17:10.000Z",
  };
}
