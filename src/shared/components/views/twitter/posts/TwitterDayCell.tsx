// One day in the zoomed Twitter month. Same chrome as the Calendar's day cell
// (cal-zoom-* classes, the UAMY price/% top row) with an analytics-first body:
//   top row  : day · likes badge in the left lane · centered $close · flex-end ±% badge
//   1 post   : its media with the caption over a bottom gradient, or the caption
//   2+ posts : a compact editorial stack with preview art and readable excerpts
//   footer   : an "N POSTS" badge in the bottom-right corner, on 2+ post days only
import { ImageControl } from "../../../charts/export/ImageControl";
import type { SyntheticEvent } from "react";
import { mediaImageSrc, mediaLargeSrc, type TwitterMedia, type TwitterPost } from "../../../../../desktop/api/twitter/twitter";
import { postKind, previewText } from "../../../../utils/features/twitter/calendar/twitterDate";
import { formatCompact, type DayStats } from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import type { TwitterDay } from "../twitterShared";

interface CellImage {
  src: string;
  remote: string | null;
  large: string | null;
  media: TwitterMedia;
}

function firstImage(post: TwitterPost, cacheDir: string | null): CellImage | null {
  for (const m of post.media) {
    const src = mediaImageSrc(m, cacheDir);
    if (src) return { src, remote: m.url ?? m.preview_image_url, large: mediaLargeSrc(m), media: m };
  }
  return null;
}

/** A cached file that went missing between list and paint falls back to X's URL. */
function fallbackToRemote(remote: string | null) {
  return (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (remote && img.src !== remote && !img.dataset.fallback) {
      img.dataset.fallback = "1";
      img.src = remote;
    }
  };
}

/** What identifies a post in a cell: the article title, else the caption. */
export function cellCaption(post: TwitterPost): string {
  if (post.post_type === "article" && post.article_title) return post.article_title;
  const text = previewText(post);
  if (text) return text;
  if (post.quoted) {
    const who = post.quoted.author_username ? `@${post.quoted.author_username}` : "a post";
    return `Quoted ${who}${post.quoted.text ? `: ${post.quoted.text}` : ""}`;
  }
  if (post.link_title) return post.link_title;
  return "";
}

const MAX_CELL_SNIPPETS = 4;

function StackedPosts({
  posts,
  cacheDir,
  onImageClick,
}: {
  posts: TwitterPost[];
  cacheDir: string | null;
  onImageClick?: (src: string, alt: string) => void;
}) {
  const visible = posts.slice(0, MAX_CELL_SNIPPETS);
  const hidden = posts.length - visible.length;
  return (
    <div className={`tw-post-stack tw-post-stack-${visible.length}`}>
      {visible.map((post, index) => {
        const image = firstImage(post, cacheDir);
        const imageSrc = image?.src ?? post.link_image_url;
        const remote = image?.remote ?? post.link_image_url;
        const kind = postKind(post);
        const canSpotlight = Boolean(imageSrc && kind !== "video" && kind !== "gif" && onImageClick);
        const caption = cellCaption(post) || "(no text)";
        return (
          <div
            key={post.id}
            className={`tw-stack-post${imageSrc ? " tw-stack-post-media" : ""}${index % 2 === 1 ? " tw-stack-post-reverse" : ""}${index === visible.length - 1 ? " tw-stack-post-last" : ""}`}
          >
            {imageSrc && (
              <ImageControl
                className="tw-stack-thumb"
                src={imageSrc}
                alt=""
                loading="lazy"
                label={`Enlarge ${caption}`}
                onError={fallbackToRemote(remote)}
                onOpen={canSpotlight ? () => onImageClick?.(image?.large ?? imageSrc, caption) : undefined}
              />
            )}
            <span className="tw-stack-copy">{caption}</span>
          </div>
        );
      })}
      {hidden > 0 && <div className="tw-more-row">+{hidden} more</div>}
    </div>
  );
}

export function TwitterDayCell({
  cell,
  stats,
  cacheDir,
  banger,
  onClick,
  onImageClick,
  onHoverStart,
  onHoverEnd,
}: {
  cell: TwitterDay;
  stats: DayStats | null;
  cacheDir: string | null;
  banger?: boolean;
  onClick?: () => void;
  onImageClick?: (src: string, alt: string) => void;
  onHoverStart?: (cell: TwitterDay, rect: DOMRect) => void;
  onHoverEnd?: () => void;
}) {
  const posts = cell.events;
  const hasPosts = posts.length > 0;
  const isWeekend = cell.dayOfWeek === 0 || cell.dayOfWeek === 6;
  const isClosed = isWeekend || Boolean(cell.holiday);
  const dp = cell.price;
  const single = posts.length === 1 ? posts[0] : null;
  const singleKind = single ? postKind(single) : null;
  const singleImage = single ? firstImage(single, cacheDir) : null;
  const singleLinkImage = single && !singleImage && singleKind !== "article" ? single.link_image_url : null;
  const isVideo = singleKind === "video" || singleKind === "gif";

  const classes = [
    "cal-zoom-cell",
    "tw-cell",
    isClosed && !hasPosts ? "cal-zoom-weekend" : "",
    hasPosts ? "cal-zoom-has-event" : "",
    singleImage || singleLinkImage ? "cal-zoom-has-image" : "",
    onClick ? "cal-zoom-cell-clickable" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={classes}
      role={onClick ? "group" : undefined}
      aria-label={onClick ? `Day ${cell.day}` : undefined}
      onClick={onClick}
      onMouseEnter={hasPosts && onHoverStart ? (e) => onHoverStart(cell, e.currentTarget.getBoundingClientRect()) : undefined}
      onMouseLeave={hasPosts && onHoverEnd ? onHoverEnd : undefined}
    >
      <div className="cal-zoom-cell-top tw-cell-top">
        {onClick ? <button type="button" className={`cal-zoom-day-open cal-zoom-day-num${isClosed && !hasPosts ? " cal-zoom-day-num-muted" : ""}`}
          aria-label={`Open day ${cell.day}`} onClick={event => { event.stopPropagation(); onClick(); }}>{cell.day}</button>
          : <span className={`cal-zoom-day-num${isClosed && !hasPosts ? " cal-zoom-day-num-muted" : ""}`}>{cell.day}</span>}
        {stats && (
          <span className="am-tag tw-cell-badge tw-cell-likes" title="Likes across the day's posts">
            <svg className="tw-heart-icon" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 13.2 2.9 8.4A3.4 3.4 0 0 1 7.7 3.6L8 4l.3-.4a3.4 3.4 0 0 1 4.8 4.8L8 13.2Z" />
            </svg>
            <span>{formatCompact(stats.likes)}</span>
            {banger && <span className="tw-cell-spark" title="Top 5% performance">✦</span>}
          </span>
        )}
        <div className="tw-cell-center">
          {dp && <span className="cal-zoom-price">${dp.close.toFixed(2)}</span>}
        </div>
        {dp && dp.pctChange !== 0 && (
          <span className={`am-tag tw-cell-badge cal-zoom-pct-chip ${dp.pctChange > 0 ? "cal-zoom-pct-up" : "cal-zoom-pct-down"}`}>
            {dp.pctChange > 0 ? "+" : ""}
            {dp.pctChange.toFixed(2)}%
          </span>
        )}
      </div>

      {cell.holiday && !hasPosts && <div className="cal-zoom-holiday">{cell.holiday}</div>}
      {isWeekend && !cell.holiday && !hasPosts && <div className="cal-zoom-closed">Market Closed</div>}

      {single && (singleImage || singleLinkImage) && (
        <div className="tw-single-media">
          {singleImage ? (
            <ImageControl
              className="tw-single-img"
              src={singleImage.src}
              alt={cellCaption(single)}
              loading="lazy"
              onError={fallbackToRemote(singleImage.remote)}
              onOpen={!isVideo && onImageClick ? () => onImageClick(singleImage.large ?? singleImage.src, cellCaption(single)) : undefined}
            />
          ) : (
            <img className="tw-single-img tw-single-img-link" src={singleLinkImage!} alt={single.link_title ?? ""} loading="lazy" />
          )}
          {isVideo && <span className="tw-play-icon">{singleKind === "gif" ? "GIF" : "▶"}</span>}
          {single.media.length > 1 && <span className="tw-media-count">+{single.media.length - 1}</span>}
          <div className="tw-caption-overlay">
            <span className="tw-caption-text tw-clamp-2">{cellCaption(single)}</span>
          </div>
        </div>
      )}

      {single && !singleImage && !singleLinkImage && (
        <div className="tw-single-text">
          <span className={`tw-caption-text tw-clamp-6${singleKind === "article" ? " tw-caption-article" : ""}`}>{cellCaption(single) || "(no text)"}</span>
        </div>
      )}

      {posts.length > 1 && <StackedPosts posts={posts} cacheDir={cacheDir} onImageClick={onImageClick} />}

      {/* A lone post needs no count: the cell already shows it whole. */}
      {stats && stats.count > 1 && <span className="am-tag tw-cell-count">{stats.count} posts</span>}
      {cell.isToday && <span className="cal-zoom-today-chip">Today</span>}
    </div>
  );
}
