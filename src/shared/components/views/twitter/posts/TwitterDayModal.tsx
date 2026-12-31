import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import type { TwitterAccount,TwitterPost } from "../../../../../desktop/api/twitter/twitter";
import {
dayContext,
deltaPct,
formatCompact,
formatPct,
formatPts,
formatSignedPct,
isBangerPost,
onThisDay,
ordinal,
postMetrics,
postSnippet,
trailingAverages,
type BangerThresholds,
type DayStats,
} from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import { longDateLabel,shortDateLabel } from "../twitterShared";
import { AmButton,AmModal } from "../../../ui";
import { Metric,PostCard,open } from "./TwitterPostCard";

function PostPick({ label, post }: { label: string; post: TwitterPost | null }) {
  if (!post) return null;
  const m = postMetrics(post);
  return (
    <div className="tw-pick">
      <span className="tw-pick-label">{label}</span>
      <span className="tw-pick-text" title={postSnippet(post, 240)}>
        {postSnippet(post, 90) || "(no text)"}
      </span>
      <span className="tw-pick-metrics">
        {formatCompact(m.impressions)} views · {formatCompact(m.engagements)} eng · {formatPct(m.er)}
      </span>
    </div>
  );
}

export function TwitterDayModal({
  account,
  dateKey,
  stats,
  dayMap,
  prices,
  cacheDir,
  bangers,
  onClose,
  onImageClick,
  onPostUpdated,
}: {
  account: TwitterAccount;
  dateKey: string;
  stats: DayStats;
  dayMap: Map<string, DayStats>;
  prices: Map<string, DailyPrice>;
  cacheDir: string | null;
  bangers: BangerThresholds | null;
  onClose: () => void;
  onImageClick: (src: string, alt: string) => void;
  onPostUpdated: (p: TwitterPost) => void;
}) {
  const price = prices.get(dateKey);
  const n = stats.count;
  const trailing = trailingAverages(dayMap, dateKey, 30);
  const context = dayContext(dayMap, prices, dateKey, 30);
  const previousYears = onThisDay(dayMap, dateKey);
  const move = price ? `${price.pctChange > 0 ? "+" : ""}${price.pctChange.toFixed(2)}%` : "no session";
  const moveTone = price ? (price.pctChange > 0 ? "up" : price.pctChange < 0 ? "down" : undefined) : undefined;

  return (
    <AmModal
      onCancel={onClose}
      classNames={{ mask: "am-modal-mask" }}
      aria-label="X post"
    >
      <div className="am-modal tw-day-modal">
        <div className="am-modal-head tw-modal-head">
          <h3 className="am-modal-title">{longDateLabel(dateKey)}</h3>
          <span className="tw-modal-count">{n === 1 ? "1 post" : `${n} posts`}</span>
        </div>

        <div className="am-modal-body tw-day-body">
          <div className="tw-summary">
            <section className="tw-summary-card tw-summary-uamy">
              <h4 className="tw-summary-title">UAMY</h4>
              <Metric k="Close" v={price ? `$${price.close.toFixed(2)}` : "N/A"} />
              <Metric k="Daily move" v={move} tone={moveTone} />
            </section>
            <section className="tw-summary-card tw-summary-posting">
              <h4 className="tw-summary-title">Posting</h4>
              <div className="tw-summary-grid">
                <Metric k="Posts" v={String(n)} />
                <Metric k="Total views" v={formatCompact(stats.impressions)} />
                <Metric k="Likes" v={formatCompact(stats.likes)} />
                <Metric k="Reposts" v={formatCompact(stats.reposts)} />
                <Metric k="Replies" v={formatCompact(stats.replies)} />
                <Metric k="Quotes" v={formatCompact(stats.quotes)} />
                <Metric k="Bookmarks" v={formatCompact(stats.bookmarks)} />
                <Metric k="Total engagements" v={formatCompact(stats.engagements)} />
                <Metric k="Engagement rate" v={formatPct(stats.er)} />
              </div>
            </section>
          </div>

          <section className="tw-derived">
            <div className="tw-derived-row">
              <Metric k="Avg views / post" v={formatCompact(stats.impressions / n)} />
              <Metric k="Avg likes / post" v={formatCompact(stats.likes / n)} />
              <Metric k="Avg engagements / post" v={formatCompact(stats.engagements / n)} />
            </div>
            {n > 1 && (
              <div className="tw-picks">
                <PostPick label="Best post" post={stats.best} />
                <PostPick label="Worst post" post={stats.worst} />
                {stats.bestEr && stats.bestEr !== stats.best && <PostPick label="Highest ER" post={stats.bestEr} />}
              </div>
            )}
          </section>

          {(price || trailing) && (
            <section className="tw-compare">
              <div className="tw-compare-grid">
                {price && <Metric k="UAMY move" v={move} tone={moveTone} />}
                {trailing && (
                  <>
                    <Metric k="Likes vs 30D daily avg" v={formatSignedPct(deltaPct(stats.likes, trailing.likes), 0)} />
                    <Metric k="Views vs 30D daily avg" v={formatSignedPct(deltaPct(stats.impressions, trailing.impressions), 0)} />
                    <Metric k="ER vs 30D avg" v={stats.er !== null && trailing.er !== null ? formatPts((stats.er - trailing.er) * 100) : "N/A"} />
                  </>
                )}
              </div>
              <div className="tw-fineprint">
                {trailing
                  ? `Averages over ${trailing.activeDays} posting days in the prior 30 days. Side by side for inspection; no causation implied.`
                  : "Not enough posting days in the prior 30 days for an average yet."}
              </div>
            </section>
          )}

          <div className="tw-post-list">
            {stats.posts.map((p) => (
              <PostCard key={p.id} account={account} post={p} cacheDir={cacheDir} banger={isBangerPost(p, bangers)} onImageClick={onImageClick} onPostUpdated={onPostUpdated} />
            ))}
          </div>

          {context && (
            <section className="tw-context">
              <span className="tw-context-title">30D context</span>
              <span>Posting volume: {ordinal(context.postingVolume)} percentile</span>
              <span>Daily likes: {ordinal(context.likes)} percentile</span>
              <span>Daily views: {ordinal(context.views)} percentile</span>
              {context.uamyMove !== null && <span>UAMY absolute move: {ordinal(context.uamyMove)} percentile</span>}
            </section>
          )}

          {previousYears.length > 0 && (
            <section className="tw-onthisday">
              <span className="tw-context-title">On this day {previousYears[0].year === Number(dateKey.slice(0, 4)) - 1 ? "last year" : `in ${previousYears[0].year}`}</span>
              {previousYears.slice(0, 1).map((hit) => {
                const m = postMetrics(hit.best);
                return (
                  <AmButton key={hit.dateKey} className="tw-onthisday-post" onClick={() => open(hit.best.url)} title="Open on X">
                    <span className="tw-pick-text">{postSnippet(hit.best, 110) || "(no text)"}</span>
                    <span className="tw-pick-metrics">
                      {shortDateLabel(hit.dateKey)} {hit.year} · {hit.stats.count} {hit.stats.count === 1 ? "post" : "posts"} · {formatCompact(m.impressions)} views · {formatCompact(m.likes)} likes · {formatPct(m.er)}
                    </span>
                  </AmButton>
                );
              })}
            </section>
          )}
        </div>

        <div className="am-modal-foot">
          <span className="tw-modal-hint"><span className="am-kbd">Esc</span> to close</span>
          <AmButton className="am-btn am-btn-lg" onClick={onClose}>
            Close
          </AmButton>
        </div>
      </div>
    </AmModal>
  );
}
