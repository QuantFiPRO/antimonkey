import type { CSSProperties } from "react";
import { ChevronLeft,ChevronRight } from "lucide-react";
import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import type { TwitterPost } from "../../../../../desktop/api/twitter/twitter";
import { formatSignedPct,isBangerDay } from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import { DAY_HEADERS,MONTH_NAMES,gridRows,type GridDay } from "../../calendar/grid/shared/calendarShared";
import { PageToolbar } from "../../../shell/navigation/toolbar/PageToolbar";
import { TwitterDayCell } from "../posts/TwitterDayCell";
import { TwitterDayModal } from "../posts/TwitterDayModal";
import type { HoverTarget } from "../posts/TwitterHoverCard";
import { dateKeyFor,type TwitterDay,type TwitterMonth } from "../twitterShared";
import { AmButton } from "../../../ui";
import type { Totals,DayStats } from "../../../../utils/features/twitter/calendar/twitterDayMetrics";
import type { NavPlacement } from "../../../../utils/ui/layout/useGridCenteredNav";
import type { Momentum,BangerThresholds } from "../../../../utils/features/twitter/analytics/content/twitterActivityAnalytics";

interface RenderTwitterCalendarMonthOptions {
  zoomed: TwitterMonth | null;
  monthTotals: Map<string, Totals>;
  toolbarStartRef: React.RefObject<HTMLDivElement | null>;
  setSelectedMonth: React.Dispatch<React.SetStateAction<string | null>>;
  modeSwitch: React.ReactNode;
  analyticsButton: React.JSX.Element;
  navRef: React.RefObject<HTMLDivElement | null>;
  navPlacement: NavPlacement;
  hasPrev: boolean;
  goPrev: () => void;
  hasNext: boolean;
  goNext: () => void;
  months: TwitterMonth[];
  avgPostsPerMonth: number;
  momentum: Momentum | null;
  toolbarEnd: React.JSX.Element;
  spotlight: React.JSX.Element | null;
  analytics: false | React.JSX.Element;
  hoverCard: false | React.JSX.Element | null;
  modalCell: GridDay<TwitterPost> | null;
  modalKey: string | null;
  modalStats: DayStats | null;
  account: "USAC_Bull" | "NYSE_UAMY";
  dayMap: Map<string, DayStats>;
  prices: Map<string, DailyPrice>;
  cacheDir: string | null;
  postBangers: BangerThresholds | null;
  setModalDay: React.Dispatch<React.SetStateAction<number | null>>;
  setSpotlightImage: React.Dispatch<React.SetStateAction<{ src: string; alt: string; } | null>>;
  onPostUpdated: (updated: TwitterPost) => void;
  gridRef: React.RefObject<HTMLDivElement | null>;
  dayBangers: BangerThresholds | null;
  openDay: (cell: TwitterDay) => void;
  setHover: React.Dispatch<React.SetStateAction<HoverTarget | null>>;
  hoverFor: (month: TwitterMonth, cell: TwitterDay, rect: DOMRect) => HoverTarget | null;
}

export function renderTwitterCalendarMonth({
  zoomed, monthTotals, toolbarStartRef, setSelectedMonth, modeSwitch, analyticsButton, navRef,
  navPlacement, hasPrev, goPrev, hasNext, goNext, months, avgPostsPerMonth, momentum, toolbarEnd,
  spotlight, analytics, hoverCard, modalCell, modalKey, modalStats, account, dayMap, prices, cacheDir,
  postBangers, setModalDay, setSpotlightImage, onPostUpdated, gridRef, dayBangers, openDay, setHover,
  hoverFor,
}: RenderTwitterCalendarMonthOptions) {
  if (zoomed) {
    const rows = gridRows(zoomed);
    const zoomedPostCount = monthTotals.get(zoomed.label)?.posts ?? zoomed.eventCount;
    return (
      <>
        <PageToolbar className="cal-toolbar cal-toolbar-centered tw-toolbar" label="Calendar controls">
          <div ref={toolbarStartRef} className="cal-toolbar-start">
            <AmButton className="cal-back-btn" onClick={() => setSelectedMonth(null)} title="All months (M)">
              All Months
            </AmButton>
            {modeSwitch}
            {analyticsButton}
          </div>
          <div
            ref={navRef}
            className="cal-month-nav cal-month-nav-centered"
            style={navPlacement.navCenter === null ? undefined : { left: navPlacement.navCenter }}
          >
            <AmButton className={`cal-nav-arrow${hasPrev ? "" : " cal-nav-arrow-disabled"}`} onClick={goPrev} disabled={!hasPrev} title="Previous month (←)" aria-label="Previous month">
              <ChevronLeft size={16} aria-hidden="true" />
            </AmButton>
            <span className="container-title">{zoomed.label.toUpperCase()}</span>
            <AmButton className={`cal-nav-arrow${hasNext ? "" : " cal-nav-arrow-disabled"}`} onClick={goNext} disabled={!hasNext} title="Next month (→)" aria-label="Next month">
              <ChevronRight size={16} aria-hidden="true" />
            </AmButton>
          </div>
          <div className="tw-toolbar-figures cal-toolbar-figures" style={navPlacement.navRight === null ? undefined : { left: navPlacement.navRight }}>
            <span className="tw-month-posts" title={`Average original posts per month across ${months.length} tracked months`}>
              <span className="tw-fig">{avgPostsPerMonth.toFixed(1)}</span> avg posts/mo
            </span>
            {momentum && (
              <span
                className="tw-momentum"
                title={
                  momentum.aligned
                    ? `${MONTH_NAMES[zoomed.month].slice(0, 3)} 1–${momentum.throughDay} vs ${momentum.vsLabel} 1–${momentum.throughDay}`
                    : `Whole month vs ${momentum.vsLabel}`
                }
              >
                {momentum.metric} <span className="tw-fig">{formatSignedPct(momentum.pct, 0)}</span> vs {momentum.vsLabel}
              </span>
            )}
            <span className="tw-month-posts" title={`Total original posts in ${zoomed.label}`}>
              <span className="tw-fig">{zoomedPostCount}</span> {zoomedPostCount === 1 ? "post" : "posts"}
            </span>
          </div>
          {toolbarEnd}
        </PageToolbar>
        {spotlight}
        {analytics}
        {hoverCard}
        {modalCell && modalKey && modalStats && (
          <TwitterDayModal
            account={account}
            dateKey={modalKey}
            stats={modalStats}
            dayMap={dayMap}
            prices={prices}
            cacheDir={cacheDir}
            bangers={postBangers}
            onClose={() => setModalDay(null)}
            onImageClick={(src, alt) => setSpotlightImage({ src, alt })}
            onPostUpdated={onPostUpdated}
          />
        )}
        <div className="calendar-page">
          <div className="container calendar-container calendar-responsive">
            <div className="cal-zoom-wrap">
              <div className="cal-zoom-day-headers">
                {DAY_HEADERS.map((dh, i) => (
                  <div key={dh} className={`cal-zoom-day-header${i === 0 || i === 6 ? " cal-zoom-weekend-header" : ""}`} data-short={dh.slice(0, 3)} aria-label={dh}>
                    <span className="cal-weekday-full">{dh}</span><span className="cal-weekday-short" aria-hidden="true">{dh.slice(0, 3)}</span>
                  </div>
                ))}
              </div>

              <div ref={gridRef} className="cal-zoom-grid" style={{ "--cal-rows": rows, "--cal-weekday-rows": gridRows(zoomed, true) } as CSSProperties}>
                {zoomed.days.map((cell, i) => {
                  if (cell === null) {
                    return <div key={`blank-${i}`} className="cal-zoom-cell cal-zoom-blank" />;
                  }
                  const key = dateKeyFor(zoomed, cell.day);
                  const stats = dayMap.get(key) ?? null;
                  return (
                    <TwitterDayCell
                      key={cell.day}
                      cell={cell}
                      stats={stats}
                      cacheDir={cacheDir}
                      banger={stats ? isBangerDay(stats, dayBangers) : false}
                      onClick={cell.events.length > 0 ? () => openDay(cell) : undefined}
                      onImageClick={(src, alt) => setSpotlightImage({ src, alt })}
                      onHoverStart={(c, rect) => setHover(hoverFor(zoomed, c, rect))}
                      onHoverEnd={() => setHover(null)}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </>
    );
  }
  return null;
}
