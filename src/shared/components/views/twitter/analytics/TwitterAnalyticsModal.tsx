import { Kpi,followersAt } from "./twitterAnalyticsKpis";
import { useTwitterAnalyticsActions } from "./data/twitterAnalyticsRefresh";
import { useTwitterAnalyticsRefresh } from "./data/useTwitterAnalyticsRefresh";
// The @USAC_Bull analytics dashboard: profile header with Refresh X Data, 30-day
// KPI cards with deltas against the preceding 30 days, the time-series chart,
// and content performance. Every number comes
// from the local store; only Refresh X Data talks to X (incremental sync).
import { useMemo,useState } from "react";
import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import {
profileImageLarge,
startTwitterSync,
type TwitterAccount,
type TwitterPost,
type TwitterSnapshot,
type TwitterStatus
} from "../../../../../desktop/api/twitter/twitter";
import { downloadFileExport } from "../../../../utils/ui/export/fileExport";
import { ExportButton } from "../../../charts/export/ExportControls";
import {
CHART_RANGES,
chartSeries,
contentBreakdown,
daysInRange,
deltaPct,
formatCompact,
formatPct,
formatPts,kpis30,
rangeStart,
shiftKey,
type ChartRange,
type DayStats
} from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import { buildTwitterAnalyticsCsv } from "../../../../utils/features/twitter/analytics/exports/twitterAnalyticsCsv";
import { TwitterAnalyticsChart,TwitterAnalyticsLegend } from "./TwitterAnalyticsChart";
import { AmButton,AmModal } from "../../../ui";


export function TwitterAnalyticsModal({
  status,
  account,
  posts,
  dayMap,
  snapshots,
  prices,
  todayKey,
  onClose,
  onStatus,
  onReload,
}: {
  status: TwitterStatus | null;
  account: TwitterAccount;
  posts: TwitterPost[];
  dayMap: Map<string, DayStats>;
  snapshots: TwitterSnapshot[];
  prices: Map<string, DailyPrice>;
  todayKey: string;
  onClose: () => void;
  onStatus: (s: TwitterStatus) => void;
  onReload: () => Promise<void>;
}) {
  const [range, setRange] = useState<ChartRange>("90D");
  const {
    importing, setImporting, toast, setToast, toastTimerRef,
  } = useTwitterAnalyticsRefresh({

  });
  const [showPrice, setShowPrice] = useState(true);
  const running = Boolean(status?.progress.running);

  const {
    showToast, pullDeltas,
  } = useTwitterAnalyticsActions({
    toastTimerRef, setToast, setImporting, account, onStatus, onReload,
  });

  const firstKey = useMemo(() => [...dayMap.keys()].sort()[0] ?? todayKey, [dayMap, todayKey]);
  const kpi = useMemo(() => kpis30(dayMap, todayKey), [dayMap, todayKey]);
  const followersNow = status?.followers_count ?? null;
  const followersThen = useMemo(() => followersAt(snapshots, todayKey, 30), [snapshots, todayKey]);
  const series = useMemo(() => chartSeries(dayMap, snapshots, rangeStart(todayKey, range, firstKey), todayKey), [dayMap, snapshots, todayKey, range, firstKey]);

  const last30 = useMemo(() => daysInRange(dayMap, shiftKey(todayKey, -29), todayKey), [dayMap, todayKey]);
  const posts30 = useMemo(() => last30.flatMap((d) => d.posts), [last30]);
  const weeksInWindow = 30 / 7;
  const postsPerWeek = kpi.current.posts / weeksInWindow;
  const previousPostsPerWeek = kpi.previous.posts / weeksInWindow;
  const activeDaysPerWeek = kpi.current.activeDays / weeksInWindow;
  const previousActiveDaysPerWeek = kpi.previous.activeDays / weeksInWindow;
  const breakdown = useMemo(() => contentBreakdown(posts30.length >= 10 ? posts30 : posts), [posts30, posts]);
  const nonZeroBreakdown = useMemo(
    () => breakdown.filter((row) => row.count > 0 || (row.avgImpressions ?? 0) > 0 || row.avgEr !== null),
    [breakdown],
  );

  const refreshDirect = async () => {
    try {
      onStatus(await startTwitterSync("manual", account));
    } catch (e) {
      showToast(String(e), true);
    }
  };

  const downloadCsv = () => {
    const filename = `twitter-analytics-${account}-${todayKey}.csv`;
    try {
      const csv = buildTwitterAnalyticsCsv({ account, posts, prices, snapshots });
      downloadFileExport({ blob: new Blob([csv], { type: "text/csv;charset=utf-8" }), filename });
    } catch (error) {
      console.error("[twitter] analytics CSV export failed:", error);
      showToast("CSV export failed", true);
    }
  };

  return (
    <AmModal
      onCancel={onClose}
      classNames={{ mask: "am-modal-mask" }}
      aria-label="X analytics"
    >
      <div className="am-modal tw-analytics-modal">
        <header className="am-modal-head tw-an-head">
          {status?.profile_image_url || account === "NYSE_UAMY" ? (
            <img
              className="tw-an-avatar"
              src={profileImageLarge(status?.profile_image_url) ?? status?.profile_image_url ?? ""}
              alt=""
            />
          ) : (
            <span className="tw-an-avatar tw-an-avatar-empty" />
          )}
          <div className="tw-an-identity">
            <span className="tw-an-title-row">
              <span className="tw-an-name">{status?.display_name ?? "N/A"}</span>
              <span className="tw-an-handle">@{status?.username ?? account}</span>
            </span>
            <span className="tw-an-counts">
              <b>{formatCompact(status?.followers_count)}</b> followers · <b>{formatCompact(status?.following_count)}</b> following · <b>{status?.counts.posts ?? posts.length}</b> tracked
              original posts
            </span>
          </div>
          <div className="tw-an-actions">
            {status?.collector_configured ? (
              <AmButton className="am-btn am-btn-primary tw-refresh-btn" disabled={importing || running} onClick={() => void pullDeltas()} title="Import any new collector posts into this calendar">
                {importing ? "Refreshing…" : "Refresh posts"}
              </AmButton>
            ) : (
              <AmButton className="am-btn am-btn-primary tw-refresh-btn" disabled={running || !status?.has_credentials} onClick={() => void refreshDirect()} title="Incremental sync: new posts since the newest stored one, a profile snapshot, and a bounded metrics refresh for recent posts">
                {running ? "Refreshing…" : "Refresh X Data"}
              </AmButton>
            )}
            <ExportButton className="am-icon-btn tw-an-export" iconSize={15} onClick={downloadCsv} aria-label="Download analytics CSV" title="Download all stored posts, metrics, UAMY prices and follower snapshots as CSV" />
            <AmButton className="am-icon-btn tw-an-close" onClick={onClose} aria-label="Close analytics" title="Close analytics">
              ×
            </AmButton>
          </div>
        </header>

        <div className="am-modal-body tw-an-body">
          <section className="tw-an-chart">
            <div className="tw-an-chart-head">
              <div className="tw-an-chart-tools">
                <TwitterAnalyticsLegend />
                <AmButton
                  className="am-toggle tw-price-toggle"
                  onClick={() => setShowPrice((value) => !value)}
                  aria-pressed={showPrice}
                  title="Show actual UAMY daily closing prices over the activity chart"
                >
                  UAMY price
                </AmButton>
              </div>
              <div className="am-tabs tw-range">
                {CHART_RANGES.map((r) => (
                  <AmButton key={r} className={`am-tab tw-range-btn${r === range ? " active" : ""}`} onClick={() => setRange(r)}>
                    {r}
                  </AmButton>
                ))}
              </div>
            </div>
            <TwitterAnalyticsChart points={series} prices={prices} showPrice={showPrice} />
          </section>

          <section className="tw-an-insights" aria-label="Last 30 days">
            <span className="tw-an-window-label">Last 30 days</span>
            <div className="tw-an-metrics">
              <Kpi label="Posts" value={String(kpi.posts)} delta={kpi.deltas.posts} />
              <Kpi label="Posts / week" value={postsPerWeek.toFixed(1)} delta={deltaPct(postsPerWeek, previousPostsPerWeek)} />
              <Kpi label="Active days / week" value={activeDaysPerWeek.toFixed(1)} delta={deltaPct(activeDaysPerWeek, previousActiveDaysPerWeek)} />
              <Kpi label="Impressions" value={formatCompact(kpi.impressions)} delta={kpi.deltas.impressions} />
              <Kpi label="Engagements" value={formatCompact(kpi.engagements)} delta={kpi.deltas.engagements} />
              <Kpi label="Engagement rate" value={formatPct(kpi.er)} delta={kpi.deltas.erPts} deltaText={kpi.deltas.erPts === null ? undefined : formatPts(kpi.deltas.erPts)} />
              <Kpi label="Avg / post" value={formatCompact(kpi.avgImpressionsPerPost)} delta={kpi.deltas.avgImpressions} />
              <Kpi label="Followers" value={formatCompact(followersNow)} delta={deltaPct(followersNow, followersThen)} deltaText={followersThen === null ? "history starts now" : undefined} />
            </div>

            {nonZeroBreakdown.length > 0 && (
              <div className="tw-an-insight-grid">
                <section className="tw-an-performance">
                  <table className="am-table tw-table">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Posts</th>
                        <th>Mix</th>
                        <th>Avg impressions</th>
                        <th>Avg engagement rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nonZeroBreakdown.map((row) => (
                        <tr key={row.type}>
                          <td>{row.label}</td>
                          <td>{row.count}</td>
                          <td className="tw-table-mix">
                            <span><i style={{ width: `${Math.round(row.share * 100)}%` }} /></span>
                            <b>{Math.round(row.share * 100)}%</b>
                          </td>
                          <td>{formatCompact(row.avgImpressions)}</td>
                          <td>{formatPct(row.avgEr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              </div>
            )}
          </section>
        </div>
      </div>
      {toast && (
        <div className={`app-toast${toast.error ? " app-toast-error" : ""}`} role={toast.error ? "alert" : "status"}>
          {toast.message}
        </div>
      )}
    </AmModal>
  );
}
