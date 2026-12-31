import type { TwitterPost, TwitterStatus } from "../../../../../desktop/api/twitter/twitter";
import { formatCompact, formatPct } from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import { DAY_HEADERS } from "../../calendar/grid/shared/calendarShared";
import type { HoverTarget } from "../posts/TwitterHoverCard";
import { dateKeyFor, kindColor, type TwitterDay, type TwitterMonth } from "../twitterShared";
import type { Totals } from "../../../../utils/features/twitter/twitterMetrics";

const MAX_OVERVIEW_DOTS = 5;

/** 0–3: how a day's impressions rank among all active days (All Months shading). */
function intensityTier(rank: number | null): number {
  if (rank === null) return 0;
  if (rank >= 90) return 3;
  if (rank >= 70) return 2;
  if (rank >= 40) return 1;
  return 0;
}


interface RenderTwitterMonthOverviewOptions {
  overviewToolbar: React.JSX.Element;
  spotlight: React.JSX.Element | null;
  analytics: false | React.JSX.Element;
  hoverCard: false | React.JSX.Element | null;
  status: TwitterStatus | null;
  account: "USAC_Bull" | "NYSE_UAMY";
  posts: TwitterPost[];
  activeMonths: number;
  months: TwitterMonth[];
  monthTotals: Map<string, Totals>;
  setSelectedMonth: React.Dispatch<React.SetStateAction<string | null>>;
  impressionRanks: Map<string, number | null>;
  setHover: React.Dispatch<React.SetStateAction<HoverTarget | null>>;
  hoverFor: (month: TwitterMonth, cell: TwitterDay, rect: DOMRect) => HoverTarget | null;
}

export function renderTwitterMonthOverview({
  overviewToolbar, spotlight, analytics, hoverCard, status, account, posts, activeMonths, months,
  monthTotals, setSelectedMonth, impressionRanks, setHover, hoverFor,
}: RenderTwitterMonthOverviewOptions) {
  return (
    <div className="calendar-page">
      {overviewToolbar}
      {spotlight}
      {analytics}
      {hoverCard}
      <div className="container calendar-container calendar-responsive">
        <div className="container-header tw-overview-header">
          <span className="container-title">Calendar</span>
          <span className="container-source">
            @{status?.username ?? account} · {posts.length} original posts across {activeMonths} months
          </span>
        </div>

        {posts.length === 0 && (
          <div className="tw-empty">
            {status?.has_credentials
              ? "No posts stored yet. Open Analytics and press Refresh X Data to import the account's history."
              : "Add X_API_BEARER_TOKEN (or the consumer key and secret) to the app's .env, then restart."}
          </div>
        )}

        <div className="cal-grid-scroll">
          {months.map((month) => {
            const hasPosts = month.eventCount > 0;
            const totals = monthTotals.get(month.label);
            return (
              <div key={month.label} className={`cal-month${hasPosts ? "" : " cal-month-empty"}`} onClick={() => setSelectedMonth(month.label)}>
                <div className="cal-month-header tw-month-header">
                  <button type="button" className="tw-month-title tw-month-open" aria-label={`Open ${month.label}`} onClick={event => { event.stopPropagation(); setSelectedMonth(month.label); }}>
                    {month.label}
                    {hasPosts && <span className="cal-month-badge">{month.eventCount}</span>}
                  </button>
                  {hasPosts && totals && (
                    <div className="tw-month-stats">
                      {totals.posts} {totals.posts === 1 ? "post" : "posts"} · {formatCompact(totals.impressions)} views · {formatPct(totals.er, 1)} ER
                    </div>
                  )}
                </div>
                <div className="cal-day-headers">
                  {DAY_HEADERS.map((dh) => (
                    <div key={dh} className="cal-day-header" aria-label={dh}>
                      {dh.slice(0, 3)}
                    </div>
                  ))}
                </div>
                <div className="cal-days">
                  {month.days.map((cell, i) => {
                    if (cell === null) return <div key={`blank-${i}`} className="cal-day cal-day-blank" />;
                    const key = dateKeyFor(month, cell.day);
                    const has = cell.events.length > 0;
                    const tier = has ? intensityTier(impressionRanks.get(key) ?? null) : 0;
                    return (
                      <div
                        key={cell.day}
                        className={`cal-day${has ? ` cal-day-has-event tw-mini-t${tier}` : ""}`}
                        onMouseEnter={has ? (e) => setHover(hoverFor(month, cell, e.currentTarget.getBoundingClientRect())) : undefined}
                        onMouseLeave={has ? () => setHover(null) : undefined}
                      >
                        <span className="cal-day-num">{cell.day}</span>
                        {has && (
                          <div className="cal-day-dots">
                            {cell.events.slice(0, MAX_OVERVIEW_DOTS).map((p) => (
                              <span key={p.id} className="cal-day-dot" style={{ backgroundColor: kindColor(p) }} />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
