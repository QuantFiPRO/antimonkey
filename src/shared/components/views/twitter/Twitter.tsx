import { renderTwitterCalendarDialogs } from "./calendar/TwitterCalendarDialogs";
import { renderTwitterCalendarMonth } from "./calendar/TwitterCalendarMonth";
import { useTwitterCalendarData } from "./calendar/useTwitterCalendarData";
import { useCallback,useEffect,useMemo,useRef,useState,type ReactNode } from "react";
import { type DailyPrice } from "../../../../desktop/api/markets/market/influxdb";
import {
type TwitterAccount,type TwitterPost,
type TwitterSnapshot,
type TwitterStatus
} from "../../../../desktop/api/twitter/twitter";
import {
bangerThresholds,
buildDayStats,
dateKeyOf,
dayBangerThresholds,isBangerDay,
monthMomentum,
percentileRank,
sumDays
} from "../../../utils/features/twitter/analytics/twitterAnalytics";
import { useGridCenteredNav } from "../../../utils/ui/layout/useGridCenteredNav";
import { MONTH_NAMES } from "../calendar/grid/shared/calendarShared";
import { PageToolbar } from "../../shell/navigation/toolbar/PageToolbar";
import { IconRefresh } from "../../shell/navigation/icons/Icons";
import { type HoverTarget } from "./posts/TwitterHoverCard";
import { buildTwitterMonths,dateKeyFor,monthDayStats,monthDaysFor,previousMonth,type TwitterDay,type TwitterMonth } from "./twitterShared";
import { AmButton } from "../../ui";
import { PageLoader } from "../../shell/loading/orb/LoadingOrb";
import { renderTwitterMonthOverview } from "./calendar/TwitterMonthOverview";

function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export function Twitter({
  account,
  modeSwitch,
  refreshVersion = 0,
  onFetchNewPosts,
  fetchingNewPosts = false,
}: {
  account: TwitterAccount;
  modeSwitch: ReactNode;
  refreshVersion?: number;
  /** Pulls the account's newest posts from X now (the app owns the run and its notice). */
  onFetchNewPosts?: () => void;
  fetchingNewPosts?: boolean;
}) {
  const [posts, setPosts] = useState<TwitterPost[]>([]);
  const [status, setStatus] = useState<TwitterStatus | null>(null);
  const [snapshots, setSnapshots] = useState<TwitterSnapshot[]>([]);
  const [prices, setPrices] = useState<Map<string, DailyPrice>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [spotlightImage, setSpotlightImage] = useState<{ src: string; alt: string } | null>(null);
  const now = new Date();
  const todayKey = dateKeyOf(now);
  const currentMonthLabel = `${MONTH_NAMES[now.getMonth()]} ${now.getFullYear()}`;
  const [selectedMonth, setSelectedMonth] = useState<string | null>(currentMonthLabel);
  const [modalDay, setModalDay] = useState<number | null>(null);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [hover, setHover] = useState<HoverTarget | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const toolbarStartRef = useRef<HTMLDivElement>(null);
  const toolbarEndRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef(account);
  const refreshVersionRef = useRef(refreshVersion);
  accountRef.current = account;

  const {
    reload,
  } = useTwitterCalendarData({
    account, accountRef, setPosts, setStatus, setSnapshots, setLoadError, setLoading, setHover,
    setModalDay, setPrices, refreshVersionRef, refreshVersion,
  });

  const dayMap = useMemo(() => buildDayStats(posts), [posts]);
  const months = useMemo(() => buildTwitterMonths(posts, prices, new Date(`${todayKey}T12:00:00`)), [posts, prices, todayKey]);
  const postBangers = useMemo(() => bangerThresholds(posts), [posts]);
  const dayBangers = useMemo(() => dayBangerThresholds([...dayMap.values()]), [dayMap]);
  const impressionRanks = useMemo(() => {
    const values: number[] = [];
    for (const day of dayMap.values()) {
      if (day.count > 0) values.push(day.impressions);
    }
    const out = new Map<string, number | null>();
    for (const [key, d] of dayMap) out.set(key, values.length >= 10 ? percentileRank(values, d.impressions) : null);
    return out;
  }, [dayMap]);
  const monthTotals = useMemo(() => new Map(months.map((m) => [m.label, sumDays(monthDayStats(m, dayMap))])), [months, dayMap]);

  const activeMonths = months.filter((m) => m.eventCount > 0).length;
  const avgPostsPerMonth = months.length > 0 ? posts.length / months.length : 0;
  const zoomedIdx = selectedMonth ? months.findIndex((m) => m.label === selectedMonth) : -1;
  const zoomed = zoomedIdx >= 0 ? months[zoomedIdx] : null;
  const hasPrev = zoomedIdx > 0;
  const hasNext = zoomedIdx >= 0 && zoomedIdx < months.length - 1;
  const goPrev = useCallback(() => {
    if (zoomedIdx > 0) setSelectedMonth(months[zoomedIdx - 1].label);
  }, [zoomedIdx, months]);
  const goNext = useCallback(() => {
    if (zoomedIdx >= 0 && zoomedIdx < months.length - 1) setSelectedMonth(months[zoomedIdx + 1].label);
  }, [zoomedIdx, months]);
  const cacheDir = status?.cache_dir ?? null;

  const momentum = useMemo(() => {
    if (!zoomed) return null;
    return monthMomentum(monthDaysFor(zoomed, dayMap), monthDaysFor(previousMonth(zoomed), dayMap), todayKey);
  }, [zoomed, dayMap, todayKey]);
  // Month nav centered over the grid's Wednesday column, whatever the rails do.
  const navPlacement = useGridCenteredNav(gridRef, navRef, toolbarStartRef, Boolean(zoomed) && !loading && !loadError, toolbarEndRef);

  // Day NUMBER, not cell: a refresh rebuilds `months`, so re-derive the cell.
  const modalCell = useMemo(
    () => (modalDay && zoomed ? zoomed.days.find((d) => d?.day === modalDay) ?? null : null),
    [modalDay, zoomed],
  );
  const modalKey = modalCell && zoomed ? dateKeyFor(zoomed, modalCell.day) : null;
  const modalStats = modalKey ? dayMap.get(modalKey) ?? null : null;

  // Keyboard: ←/→ months, Esc closes the topmost layer, A analytics, M all months.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      switch (e.key) {
        case "Escape":
          if (spotlightImage) setSpotlightImage(null);
          else if (modalDay) setModalDay(null);
          else if (analyticsOpen) setAnalyticsOpen(false);
          break;
        case "ArrowLeft":
          if (zoomed && !modalDay && !analyticsOpen && !spotlightImage) goPrev();
          break;
        case "ArrowRight":
          if (zoomed && !modalDay && !analyticsOpen && !spotlightImage) goNext();
          break;
        case "a":
        case "A":
          setSpotlightImage(null);
          setModalDay(null);
          setAnalyticsOpen((v) => !v);
          break;
        case "m":
        case "M":
          setSpotlightImage(null);
          setModalDay(null);
          setAnalyticsOpen(false);
          setSelectedMonth(null);
          break;
        default:
          return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [spotlightImage, modalDay, analyticsOpen, zoomed, goPrev, goNext]);

  const openDay = (cell: TwitterDay) => {
    if (cell.events.length === 0) return;
    setHover(null);
    setModalDay(cell.day);
  };

  const onPostUpdated = (updated: TwitterPost) => setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));

  const hoverFor = (month: TwitterMonth, cell: TwitterDay, rect: DOMRect): HoverTarget | null => {
    const dateKey = dateKeyFor(month, cell.day);
    const stats = dayMap.get(dateKey);
    if (!stats) return null;
    return { dateKey, stats, price: prices.get(dateKey), rect, banger: isBangerDay(stats, dayBangers) };
  };

  const analyticsButton = (
    <AmButton className="cal-back-btn tw-analytics-btn" onClick={() => setAnalyticsOpen(true)} title="Analytics dashboard (A)">
      Analytics
    </AmButton>
  );
  // Manual post fetch: the one Twitter-specific refresh, kept on the page it serves.
  const toolbarEnd = (
    <div ref={toolbarEndRef} className="cal-toolbar-end">
      {onFetchNewPosts && (
        <AmButton
          className="am-icon-btn tw-fetch-btn"
          onClick={onFetchNewPosts}
          disabled={fetchingNewPosts}
          aria-busy={fetchingNewPosts}
          title={fetchingNewPosts ? "Fetching new posts…" : `Fetch new @${account} posts`}
          aria-label={`Fetch new @${account} posts`}
        >
          <IconRefresh />
        </AmButton>
      )}
    </div>
  );
  const overviewToolbar = (
    <PageToolbar className="cal-toolbar tw-toolbar" label="Calendar controls">
      <div className="cal-toolbar-start">{modeSwitch}{analyticsButton}</div>
      {toolbarEnd}
    </PageToolbar>
  );
  if (loading) {
    return (
      <>
        {overviewToolbar}
        {/* The orb alone: no calendar frame or title until the month can draw. */}
        <div className="calendar-page">
          <PageLoader label="Loading posts" />
        </div>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        {overviewToolbar}
        <div className="calendar-page">
          <div className="container calendar-container calendar-responsive">
            <div className="container-header">
              <span className="container-title">Calendar</span>
            </div>
            <div className="calendar-placeholder tw-load-error">
              <span>Twitter store unavailable: {loadError}</span>
            </div>
          </div>
        </div>
      </>
    );
  }

  const {
    spotlight, analytics, hoverCard,
  } = renderTwitterCalendarDialogs({
    spotlightImage, setSpotlightImage, analyticsOpen, status, account, posts, dayMap, snapshots, prices,
    todayKey, setAnalyticsOpen, setStatus, reload, hover, modalDay,
  });
  // ─── Zoomed single-month view ───
  const rendered = renderTwitterCalendarMonth({
    zoomed, monthTotals, toolbarStartRef, setSelectedMonth, modeSwitch, analyticsButton, navRef,
    navPlacement, hasPrev, goPrev, hasNext, goNext, months, avgPostsPerMonth, momentum, toolbarEnd,
    spotlight, analytics, hoverCard, modalCell, modalKey, modalStats, account, dayMap, prices, cacheDir,
    postBangers, setModalDay, setSpotlightImage, onPostUpdated, gridRef, dayBangers, openDay, setHover,
    hoverFor,
  });
  if (rendered) return rendered;

  return renderTwitterMonthOverview({
    overviewToolbar, spotlight, analytics, hoverCard, status, account, posts, activeMonths, months,
    monthTotals, setSelectedMonth, impressionRanks, setHover, hoverFor,
  });
}
