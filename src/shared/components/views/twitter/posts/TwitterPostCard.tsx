import { useState } from "react";
import { ImageControl } from "../../../charts/export/ImageControl";
import {
mediaImageSrc,
mediaLargeSrc,
openExternal,
refreshTwitterPost,
type TwitterAccount,
type TwitterMedia,
type TwitterPost,
} from "../../../../../desktop/api/twitter/twitter";
import { displayText,localDateTimeLabel,localTimeLabel,textSegments } from "../../../../utils/features/twitter/calendar/twitterDate";
import { formatCompact,formatPct,postMetrics } from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import { AmButton } from "../../../ui";

export function open(url: string | null | undefined) {
  if (!url) return;
  void openExternal(url).catch((e) => console.error("[twitter] open url failed:", e));
}

function PostText({ post }: { post: TwitterPost }) {
  const segments = textSegments(displayText(post), post.entities);
  return (
    <p className="tw-post-text">
      {segments.map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{s.text}</span>
        ) : (
          <AmButton key={i} className="tw-inline-link" title={s.href} onClick={() => open(s.href)}>
            {s.label}
          </AmButton>
        ),
      )}
    </p>
  );
}

function MediaItem({
  m,
  cacheDir,
  alt,
  onImageClick,
}: {
  m: TwitterMedia;
  cacheDir: string | null;
  alt: string;
  onImageClick: (src: string, alt: string) => void;
}) {
  const isVideo = m.type === "video" || m.type === "animated_gif";
  const poster = mediaImageSrc(m, cacheDir) ?? undefined;
  if (isVideo && m.best_video_url) {
    const gif = m.type === "animated_gif";
    // Native playback, never autoplay; GIFs loop silently once started.
    return <video className="tw-gallery-video" src={m.best_video_url} poster={poster} aria-label={m.alt_text ?? alt} controls loop={gif} muted={gif} playsInline preload="metadata" />;
  }
  const src = mediaImageSrc(m, cacheDir);
  if (!src) return <div className="tw-gallery-missing">Media unavailable</div>;
  return <ImageControl className="tw-gallery-img" src={src} alt={m.alt_text ?? alt} loading="lazy" onOpen={() => onImageClick(mediaLargeSrc(m) ?? src, m.alt_text ?? alt)} />;
}

export function Metric({ k, v, tone }: { k: string; v: string; tone?: "up" | "down" }) {
  return (
    <div className="tw-metric">
      <span className="tw-metric-k">{k}</span>
      <span className={`tw-metric-v${tone ? ` tw-${tone}` : ""}`}>{v}</span>
    </div>
  );
}

export function PostCard({
  post,
  account,
  cacheDir,
  banger,
  onImageClick,
  onPostUpdated,
}: {
  post: TwitterPost;
  account: TwitterAccount;
  cacheDir: string | null;
  banger: boolean;
  onImageClick: (src: string, alt: string) => void;
  onPostUpdated: (p: TwitterPost) => void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const m = postMetrics(post);
  const hasMetrics = post.metrics !== null;

  const refresh = async () => {
    setRefreshing(true);
    setError("");
    try {
      onPostUpdated(await refreshTwitterPost(post.id, account));
    } catch (e) {
      setError(String(e));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <article className={`tw-post${post.deleted ? " tw-post-deleted" : ""}`}>
      <header className="tw-post-head">
        <time className="tw-post-time" title={localDateTimeLabel(post.created_at)}>
          {localTimeLabel(post.created_at)}
        </time>
        {banger && (
          <span className="tw-spark" title="Top 5% performance">
            ✦
          </span>
        )}
        {post.deleted && <span className="am-tag tw-deleted-chip">Deleted on X</span>}
        <span className="tw-post-spacer" />
        <AmButton className="am-btn" disabled={refreshing} onClick={() => void refresh()} title="Re-read this post from X (one API call)">
          {refreshing ? "Refreshing…" : "Refresh"}
        </AmButton>
        <AmButton className="am-btn" onClick={() => open(post.url)}>
          Open on X
        </AmButton>
      </header>

      {post.post_type === "article" && (
        <div className="tw-article-block">
          <span className="tw-article-title">{post.article_title || "Untitled article"}</span>
          <AmButton className="tw-inline-link" onClick={() => open(post.article_url ?? post.url)}>
            Open article
          </AmButton>
        </div>
      )}

      <PostText post={post} />

      {post.quoted && (
        <blockquote
          className="tw-quote"
          role={post.quoted.author_username && post.quoted.id ? "link" : undefined}
          tabIndex={post.quoted.author_username && post.quoted.id ? 0 : undefined}
          aria-label={post.quoted.author_username && post.quoted.id ? `Open quoted post by ${post.quoted.author_username}` : undefined}
          onClick={() => post.quoted?.author_username && post.quoted.id && open(`https://x.com/${post.quoted.author_username}/status/${post.quoted.id}`)}
          onKeyDown={event => { if ((event.key === "Enter" || event.key === " ") && post.quoted?.author_username && post.quoted.id) { event.preventDefault(); open(`https://x.com/${post.quoted.author_username}/status/${post.quoted.id}`); } }}
        >
          <span className="tw-quote-author">
            {post.quoted.author_name ?? ""}
            {post.quoted.author_username ? ` @${post.quoted.author_username}` : ""}
          </span>
          <span className="tw-quote-text">{post.quoted.text ?? ""}</span>
        </blockquote>
      )}

      {post.media.length > 0 && (
        <div className={`tw-gallery tw-gallery-${Math.min(post.media.length, 4)}`}>
          {post.media.map((mm) => (
            <MediaItem key={mm.media_key} m={mm} cacheDir={cacheDir} alt={displayText(post)} onImageClick={onImageClick} />
          ))}
        </div>
      )}

      {post.post_type !== "article" && post.link_url && (
        <AmButton className="tw-link-card" onClick={() => open(post.link_url)}>
          {post.link_image_url && <img className="tw-link-card-img" src={post.link_image_url} alt="" loading="lazy" />}
          <span className="tw-link-card-body">
            <span className="tw-link-card-title">{post.link_title ?? post.link_display ?? post.link_url}</span>
            {post.link_description && <span className="tw-link-card-desc">{post.link_description}</span>}
            <span className="tw-link-card-host">{post.link_display ?? post.link_url}</span>
          </span>
        </AmButton>
      )}

      {hasMetrics && (
        <>
          <div className="tw-metric-strip">
            <Metric k="Views" v={formatCompact(m.impressions)} />
            <Metric k="Likes" v={formatCompact(m.likes)} />
            <Metric k="Engagements" v={formatCompact(m.engagements)} />
            <Metric k="ER" v={formatPct(m.er)} />
            <Metric k="Bookmarks" v={formatCompact(m.bookmarks)} />
          </div>
          <div className="tw-metric-secondary">
            <span>{formatCompact(m.reposts)} reposts</span>
            <span>{formatCompact(m.replies)} replies</span>
            <span>{formatCompact(m.quotes)} quotes</span>
          </div>
        </>
      )}

      {error && <div className="tw-post-error" role="alert">{error}</div>}

      <footer className="tw-post-foot">
        <span>{localDateTimeLabel(post.created_at)}</span>
        <span>Metrics as of {localDateTimeLabel(post.last_updated_at)}</span>
      </footer>
    </article>
  );
}
