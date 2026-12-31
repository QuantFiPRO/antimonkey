import type { TwitterSnapshot } from "../../../../../desktop/api/twitter/twitter";
import { localDateKey } from "../../../../utils/features/twitter/calendar/twitterDate";
import { formatSignedPct,shiftKey } from "../../../../utils/features/twitter/analytics/twitterAnalytics";

export function Kpi({ label, value, delta, deltaText }: { label: string; value: string; delta: number | null; deltaText?: string }) {
  const text = deltaText ?? formatSignedPct(delta);
  const tone = delta === null ? "" : delta > 0 ? " tw-up" : delta < 0 ? " tw-down" : "";
  return (
    <div className="tw-kpi">
      <span className="tw-kpi-label">{label}</span>
      <span className="tw-kpi-value">{value}</span>
      <span className={`tw-kpi-delta${tone}`} title="vs the preceding 30 days">
        {delta === null && !deltaText ? "no prior period" : text}
      </span>
    </div>
  );
}

/** Follower count from the snapshot closest to (and not after) `daysAgo` days back. */
export function followersAt(snapshots: TwitterSnapshot[], todayKey: string, daysAgo: number): number | null {
  const cutoff = shiftKey(todayKey, -daysAgo);
  let best: TwitterSnapshot | null = null;
  for (const s of snapshots) {
    if (s.follower_count === null) continue;
    if ((s.date_key ?? localDateKey(s.taken_at)) <= cutoff) best = s;
  }
  return best?.follower_count ?? null;
}
