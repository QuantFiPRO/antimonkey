import { renderDesktopDashboard } from "../../dashboard/DesktopDashboardView";
import { lazy,Suspense,useState,useEffect,useCallback } from "react";
import { NAV_ITEMS } from "../navigation/constants";
import "../../../shared/styles/shell/base.css";
// Shared primitives come before every page stylesheet so a page rule can
// specialise one without redefining it.
import "../../../shared/styles/primitives/primitives.css";
import "../../../shared/styles/shell/layout/layout.css";
import "../../../shared/styles/market/dashboard/dashboard.css";
import "../../../shared/styles/shell/utilities.css";
import "../../../shared/styles/shell/motion/animations.css";
import "../../../shared/styles/pages/calendar/calendar.css";
import "../../../shared/styles/pages/calendar/dialogs/calendar-dialogs.css";
import "../../../shared/styles/pages/editorial/directory/leadership/leadership.css";
import "../../../shared/styles/pages/editorial/research/transcripts/transcripts.css";
import "../../../shared/styles/market/commercial/offtake.css";
import "../../../shared/styles/pages/editorial/directory/projects.css";
import "../../../shared/styles/pages/editorial/checklist/checklist.css";
import "../../../shared/styles/pages/atlas/atlas.css";
import "../../../shared/styles/pages/editorial/research/timeline/timeline.css";
import "../../../shared/styles/pages/editorial/content/content.css";
import "../../../shared/styles/pages/twitter/twitter.css";
import "../../../shared/styles/market/commercial/options-flow.css";

import { NAV_ICONS } from "../../../shared/components/shell/navigation/icons/NavIcons";
import { AppSidebar } from "../../../shared/components/shell/navigation/sidebar/AppSidebar";
import { AppShell } from "../../../shared/components/shell/navigation/AppShell";
import { sharedPageBackground } from "../../../shared/components/shell/background/pageBackgrounds";
import { AmButton,AmTooltip } from "../../../shared/components/ui";
import { PageLoader } from "../../../shared/components/shell/loading/orb/LoadingOrb";
import { calendarModeFromStorage,type CalendarMode } from "../../../shared/components/views/calendar/grid/mode/calendarMode";
import { Checklist } from "../../../shared/components/views/editorial/operators/checklist/Checklist";
import { ImageExportPreviewHost } from "../../../shared/components/charts/export/ImageExportPreview";
import type { ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";
import { useDesktopDashboard } from "../../dashboard/useDesktopDashboard";
import { DeployStatus } from "../deploy/DeployStatus";
import { desktopIntegrations } from "../../api/integrations";

// Page code, editor libraries, reference inventories and book data are loaded
// when the page opens. The dashboard and startup intro keep their own graph.
const Offtake = lazy(() => import("../../../shared/components/views/market/contracts/offtake/Offtake").then(module => ({ default: module.Offtake })));
const Projects = lazy(() => import("../../../shared/components/views/editorial/research/projects/Projects").then(module => ({ default: module.Projects })));
const Historical = lazy(() => import("../../../shared/components/views/market/historical/Historical").then(module => ({ default: module.Historical })));
const Deliveries = lazy(() => import("../../../shared/components/views/market/contracts/deliveries/Deliveries").then(module => ({ default: module.Deliveries })));
const Financials = lazy(() => import("../../../shared/components/views/market/financials/Financials").then(module => ({ default: module.Financials })));
const Transcripts = lazy(() => import("../../../shared/components/views/editorial/research/transcripts/Transcripts").then(module => ({ default: module.Transcripts })));
const CalendarSurface = lazy(() => import("../../../shared/components/views/calendar/grid/CalendarSurface").then(module => ({ default: module.CalendarSurface })));
const Leadership = lazy(() => import("../../../shared/components/views/editorial/operators/leadership/Leadership").then(module => ({ default: module.Leadership })));
const Atlas = lazy(() => import("../../../shared/components/views/atlas/Atlas").then(module => ({ default: module.Atlas })));
const AtlasCsvButton = lazy(() => import("../atlas/AtlasCsvButton").then(module => ({ default: module.AtlasCsvButton })));
const Timeline = lazy(() => import("../../../shared/components/views/editorial/research/timeline/Timeline").then(module => ({ default: module.Timeline })));
const Foundry = lazy(() => import("../../../shared/components/views/editorial/foundry/Foundry").then(module => ({ default: module.Foundry })));
const Content = lazy(() => import("../../../shared/components/views/editorial/operators/content/Content").then(module => ({ default: module.Content })));
const PublicNotes = lazy(() => import("../../../public/notes/NotesPage").then(module => ({ default: module.NotesPage })));
const AntimonyPage = lazy(() => import("../../../shared/components/views/market/historical/antimony/AntimonyPage").then(module => ({ default: module.AntimonyPage })));
const TollboothPage = lazy(() => import("../../antimony/tollbooth/TollboothPage").then(module => ({ default: module.TollboothPage })));
const OptionsFlow = lazy(() => import("../../../shared/components/views/market/options/OptionsFlow").then(module => ({ default: module.OptionsFlow })));
/** Pages whose only data source is an integration this desktop lacks are left out. */
const availableNavItems = () => NAV_ITEMS.filter(item => item.id !== "options-flow" || desktopIntegrations().influx);
const CHECKLIST_COLLAPSED_KEY = "antimonkey:checklist:collapsed";
const CALENDAR_MODE_KEY = "antimonkey:calendar:mode";

function App({ chartSeed }: { chartSeed: ChartSnapshot }) {
  const integrations = desktopIntegrations();
  const [financialBookPage, setFinancialBookPage] = useState<"idaho-jv-agreement" | undefined>();
  const [activeNav, setActiveNav] = useState("dashboard");
  useEffect(() => { if (activeNav !== "financials") setFinancialBookPage(undefined); }, [activeNav]);
  const [checklistCollapsed, setChecklistCollapsed] = useState(() => {
    try {
      return localStorage.getItem(CHECKLIST_COLLAPSED_KEY) === "1";
    } catch {
      // Expected fallback: Expand the checklist if its saved preference cannot be read.
      return false;
    }
  });
  const [calendarMode, setCalendarMode] = useState<CalendarMode>(() => {
    try {
      return desktopIntegrations().twitter ? calendarModeFromStorage(localStorage.getItem(CALENDAR_MODE_KEY)) : "events";
    } catch {
      return "events";
    }
  });
  const handleCalendarModeChange = useCallback((mode: CalendarMode) => {
    setCalendarMode(mode);
    try {
      localStorage.setItem(CALENDAR_MODE_KEY, mode);
    } catch {
      // Expected fallback: Apply the calendar mode for this session if storage is unavailable.
    }
  }, []);

  const dashboard = useDesktopDashboard({
    chartSeed, handleCalendarModeChange, setActiveNav,
  });
  const {
    ticker, quote, marketOpen, isRefreshing, isTwitterRefreshing, twitterRefreshToast, twitterRefreshVersion,
    fetchError, keyStats, leadership, setLeadership, leadershipLoading, avgVolume5D, avgVolume30D,
    avgVolume90D, handleFetchNewPosts, displayQuote, historicalSeedBars, earningsDisplay,
  } = dashboard;

  const toggleChecklist = useCallback(() => {
    setChecklistCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CHECKLIST_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Expected fallback: Keep the new collapse state for this session if storage is unavailable.
      }
      return next;
    });
  }, []);

  const checklistToggle = (
    <AmTooltip title={checklistCollapsed ? "Expand checklist" : "Collapse checklist"} placement="left">
      <AmButton
        className="checklist-sidebar-toggle"
        onClick={toggleChecklist}
        aria-expanded={!checklistCollapsed}
        aria-label={checklistCollapsed ? "Expand checklist" : "Collapse checklist"}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {checklistCollapsed
            ? <polyline points="15 18 9 12 15 6" />
            : <polyline points="9 18 15 12 9 6" />
          }
        </svg>
      </AmButton>
    </AmTooltip>
  );

  return (
    <>
      {twitterRefreshToast && (
        <div className={`app-toast${twitterRefreshToast.error ? " app-toast-error" : ""}`} role={twitterRefreshToast.error ? "alert" : "status"}>
          {twitterRefreshToast.message}
        </div>
      )}

      <AppShell
        background={activeNav === "board" || activeNav === "offtake" || activeNav === "antimony" || activeNav === "tollbooth" ? null : sharedPageBackground(activeNav)}
        sidebar={
          <AppSidebar activeId={activeNav} onNavigate={setActiveNav} edition="desktop"
            items={availableNavItems().map(item => { const Icon = NAV_ICONS[item.icon]; return { ...item, icon: <Icon /> }; })}
            quote={quote ? { ...quote,
              price: displayQuote.price ?? quote.price, changePercent: displayQuote.changePercent,
              regularClose: displayQuote.regularClose?.price ?? null,
              marketCap: keyStats?.marketCap || (keyStats?.sharesOutstanding ? quote.price * keyStats.sharesOutstanding : quote.marketCap || null),
              avg5D: avgVolume5D, avg30D: avgVolume30D, avg90D: avgVolume90D,
            } : null}
            earnings={quote ? earningsDisplay : null}
            loading={!quote} loadingLabel={fetchError ?? "Loading quote"}
            marketOpen={marketOpen} footerLabel={fetchError ?? (marketOpen ? "Live 60s" : null)} refreshing={isRefreshing}
            statusSlot={<DeployStatus />} />
        }
        trailing={
          // Right rail: the Daily Checklist.
          <aside className={`checklist-sidebar ${checklistCollapsed ? "collapsed" : ""}`}>
            {checklistCollapsed ? (
              <>
                {checklistToggle}
                <span className="checklist-sidebar-rail-label">Checklist</span>
              </>
            ) : (
              /* When open the toggle rides in the checklist's own header row */
              <Checklist leadingControl={checklistToggle} />
            )}
          </aside>
        }
      >
        <Suspense fallback={<PageLoader label="Loading page" />}>
        {activeNav === "dashboard" ? (
        renderDesktopDashboard(dashboard)
        ) : activeNav === "calendar" ? (
          <CalendarSurface
            mode={calendarMode}
            onModeChange={handleCalendarModeChange}
            twitterRefreshVersion={twitterRefreshVersion}
            onFetchNewPosts={integrations.twitter ? handleFetchNewPosts : undefined}
            fetchingNewPosts={isTwitterRefreshing}
          />
        ) : activeNav === "board" ? (
          <Leadership data={leadership} loading={leadershipLoading} onChange={setLeadership} quote={quote} canEdit={integrations.pocketBaseUrl !== null} />
        ) : activeNav === "transcripts" ? (
          <Transcripts />
        ) : activeNav === "offtake" ? (
          <Offtake />
        ) : activeNav === "projects" ? (
          <Projects onOpenContract={() => { setFinancialBookPage("idaho-jv-agreement"); setActiveNav("financials"); }} />
        ) : activeNav === "historical" ? (
          <Historical symbol={ticker} seedBars={historicalSeedBars} />
        ) : activeNav === "financials" ? (
          <Financials initialPageId={financialBookPage} />
        ) : activeNav === "deliveries" ? (
          <Deliveries />
        ) : activeNav === "atlas" ? (
          <Atlas regionActions={<AtlasCsvButton />} />
        ) : activeNav === "timeline" ? (
          <Timeline />
        ) : activeNav === "foundry" ? (
          <Foundry />
        ) : activeNav === "notes" ? (
          integrations.pocketBaseUrl ? <Content /> : <PublicNotes />
        ) : activeNav === "antimony" ? (
          <AntimonyPage />
        ) : activeNav === "tollbooth" ? (
          <TollboothPage />
        ) : activeNav === "options-flow" && integrations.influx ? (
          <OptionsFlow />
        ) : (
          <div className="page-placeholder">
            <div className="page-placeholder-icon">
              {(() => {
                const item = NAV_ITEMS.find((n) => n.id === activeNav);
                if (item) {
                  const Icon = NAV_ICONS[item.icon];
                  return Icon ? <Icon /> : null;
                }
                return null;
              })()}
            </div>
            <h2 className="page-placeholder-title">
              {NAV_ITEMS.find((n) => n.id === activeNav)?.label || activeNav}
            </h2>
            <p className="page-placeholder-desc">This page is under construction.</p>
          </div>
        )}
        </Suspense>
      </AppShell>
      <ImageExportPreviewHost />
    </>
  );
}

export default App;
