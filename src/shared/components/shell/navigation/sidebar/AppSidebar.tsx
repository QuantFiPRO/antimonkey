import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { AmButton, AmTooltip } from "../../../ui";
import { LiveNumber } from "../../LiveNumber";
import { QuoteChangePill } from "../../../views/market/quote/QuoteChangePill";
import { VolumeStats } from "../../../views/market/quote/VolumeStats";
import { AppBrand } from "../branding/AppBrand";
import { formatMarketCap, formatPrice } from "../../../../utils/ui/formatters";
import { createSidebarTransition } from "../../../../utils/ui/motion/transitions/sidebarTransition";
import "../../../../styles/shell/layout/sidebar/sidebar.css";
import { SidebarDropSlot } from "./SidebarDropSlot";
import { DedicationButton } from "./DedicationButton";
import { useMediaQuery } from "../../../../utils/ui/layout/useMediaQuery";

export interface SidebarQuote {
  price: number;
  changePercent: number | null;
  open: number | null;
  previousClose: number | null;
  /** Latest completed regular close, distinct from the prior-day return base. */
  regularClose?: number | null;
  low: number | null;
  high: number | null;
  vwap: number | null;
  marketCap: number | null;
  volume: number | null;
  avg5D: number | null;
  avg30D: number | null;
  avg90D: number | null;
}

export interface SidebarItem {
  id: string;
  label: string;
  icon: ReactNode;
  desktopOnly?: boolean;
}

/** The same rail in both builds, supplied only with safe display data. */
export function AppSidebar({ activeId, onNavigate, items, edition, quote, earnings, loading = false,
  loadingLabel = "Loading quote", marketOpen, footerLabel, refreshing = false, statusSlot }: {
  activeId: string;
  onNavigate: (id: string) => void;
  items: readonly SidebarItem[];
  edition: "desktop" | "web";
  quote: SidebarQuote | null;
  earnings?: { dte: string; date: string } | null;
  loading?: boolean;
  loadingLabel?: string;
  marketOpen: boolean;
  /** The quote feed's state beside the market status ("Live 60s"), when it has one. */
  footerLabel: string | null;
  refreshing?: boolean;
  /** Extra rail content between the quote card and the navigation; the desktop build
      supplies its admin-only status here, so the public build carries none of it. */
  statusSlot?: ReactNode;
}) {
  const mobile = useMediaQuery("(max-width: 760px)");
  const [manuallyCollapsed, setCollapsed] = useState(false);
  // A phone keeps the 48px rail in the layout; expanding it opens the full
  // rail as a drawer over the page instead of squeezing the page beside it.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = mobile && drawerOpen;
  const collapsed = mobile ? !drawer : manuallyCollapsed;
  useEffect(() => { if (!mobile) setDrawerOpen(false); }, [mobile]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);
  const sidebarRef = useRef<HTMLElement>(null);
  const transition = useRef<ReturnType<typeof createSidebarTransition> | null>(null);
  useLayoutEffect(() => {
    if (!sidebarRef.current) return;
    const controller = createSidebarTransition(sidebarRef.current);
    transition.current = controller;
    return () => { controller.dispose(); transition.current = null; };
  }, []);
  useLayoutEffect(() => { transition.current?.play(); }, [collapsed]);
  const toggle = () => {
    if (mobile) return setDrawerOpen(value => !value);
    transition.current?.capture();
    setCollapsed(value => !value);
  };
  const navigate = (id: string) => {
    setDrawerOpen(false);
    onNavigate(id);
  };
  const positive = (quote?.changePercent ?? 0) >= 0;
  const missing = () => loading ? <LiveNumber value={null} /> : "N/A";
  const stats = [
    ["Open", quote?.open], ["Close", quote?.regularClose !== undefined ? quote.regularClose : quote?.previousClose],
    ["Low", quote?.low], ["High", quote?.high],
    ["VWAP", quote?.vwap], ["MCap", quote?.marketCap],
  ] as const;
  const marketLabel = marketOpen ? "Market Open" : "Market Closed";
  const statusSummary = [marketOpen ? "Market open" : "Market closed", footerLabel, refreshing ? "refreshing" : null]
    .filter(Boolean).join(" · ");

  const toggleIcon = mobile
    ? collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />
    : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points={collapsed ? "9 18 15 12 9 6" : "15 18 9 12 15 6"} />
    </svg>;

  return <>{drawer && <div className="sidebar-scrim" aria-hidden="true" onClick={() => setDrawerOpen(false)} />}
  <aside ref={sidebarRef} data-edition={edition} data-drawer={drawer || undefined} className={`sidebar${collapsed ? " collapsed" : ""}`}>
    <div className="sidebar-header">
      <AppBrand />
      <AmTooltip title={mobile ? "" : collapsed ? "Expand sidebar" : "Collapse sidebar"} placement="right">
        <AmButton className="sidebar-toggle" onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
          {toggleIcon}
        </AmButton>
      </AmTooltip>
    </div>
    {/* A phone drawer is navigation only: the dashboard shows the quote under its chart. */}
    {!mobile && <div className="price-card">
      {!collapsed && <div className={loading ? "price-card-loading" : "price-card-details"} aria-label={loading ? loadingLabel : undefined}>
        <div className="price-card-price-row">
          <span className={`price-card-price${quote ? positive ? " up" : " down" : ""}`}>
            {quote ? <>
              <LiveNumber value={quote.price} prefix={edition === "web" ? "" : undefined} />
            </> : loading ? <LiveNumber value={null} className="metric-skeleton-price" /> : "N/A"}
          </span>
          {quote?.changePercent != null || loading
            ? <QuoteChangePill value={quote?.changePercent} className="price-card-pct" />
            : <span className="price-card-pct quote-change-pill">N/A</span>}
        </div>
        <div className="price-card-stats">
          {stats.map(([label, value]) => <div className="am-kv" data-quote-stat={label.toLowerCase()} key={label}>
            <span className="am-kv-key">{label}</span>
            <span className="am-kv-value">{value != null && value > 0
              ? label === "MCap" ? formatMarketCap(value) : formatPrice(value) : missing()}</span>
          </div>)}
        </div>
        <VolumeStats volume={quote?.volume} avg5D={quote?.avg5D ?? null} avg30D={quote?.avg30D ?? null} avg90D={quote?.avg90D ?? null} loading={loading} />
        {/* No date, announced or estimated, means no row: an "N/A" here reads as broken. */}
        {(earnings || loading) && <div className="earnings-row">
          <span className="earnings-label">Earnings</span>
          <span className="earnings-t">{earnings?.dte ?? missing()}</span>
          <span className="earnings-date">{earnings?.date ?? missing()}</span>
        </div>}
      </div>}
    </div>}
    {statusSlot && <div className="sidebar-status-slot">{statusSlot}</div>}
    <nav className="sidebar-nav" aria-label="Main navigation">
      {items.map(item => {
        // A phone has no hover: a tapped icon's label would stick over the page.
        return <AmTooltip key={item.id} title={collapsed && !mobile ? item.label : ""} placement="right">
          <AmButton className={`nav-btn${activeId === item.id ? " active" : ""}`}
            aria-label={item.label} aria-current={activeId === item.id ? "page" : undefined}
            onClick={() => navigate(item.id)}>
            {item.desktopOnly && <span className="nav-desktop-dot" aria-hidden="true" />}
            <span className="nav-icon">{item.icon}</span>
            {!collapsed && <span className="nav-label">{item.label}</span>}
          </AmButton>
        </AmTooltip>;
      })}
    </nav>
    <SidebarDropSlot />
    {/* Market status closes the rail in both states; the feed heartbeat rides
        beside it while the quote is live. Collapsed, the dot alone remains and
        the tooltip carries the words. */}
    <div className="sidebar-foot">
    <AmTooltip title={collapsed && !mobile ? statusSummary : ""} placement="right">
      <div className="sidebar-footer">
        <div className="sidebar-market">
          <span className={`market-dot ${marketOpen ? "open" : "closed"}`} aria-hidden="true" />
          <span className={collapsed ? "sidebar-sr-only" : `market-label ${marketOpen ? "open" : "closed"}`}>
            {collapsed ? statusSummary : marketLabel}
          </span>
        </div>
        {footerLabel && !collapsed && <div className="heartbeat-indicator">
          <span className={`heartbeat-dot${refreshing ? " active" : ""}`} aria-hidden="true" />
          <span className="heartbeat-text">{footerLabel}</span>
        </div>}
      </div>
    </AmTooltip>
    <DedicationButton mobile={mobile} />
    </div>
  </aside></>;
}
