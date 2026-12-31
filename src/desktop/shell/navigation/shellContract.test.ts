import { describe,expect,it } from "vitest";
import { stylesheetSource } from "../../../shared/styles/shell/stylesheetSource";

/**
 * The inset shell (2026-10-07): both builds render one AppShell, there is no
 * global top header, and page-specific controls live inside the content
 * panel. This pins that shape so the old header slots cannot come back.
 */
const SOURCES = import.meta.glob<string>(["../../../**/*.{ts,tsx}", "!../../../**/*.test.{ts,tsx}"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const STYLES = import.meta.glob<string>("../../../**/*.css", { query: "?raw", import: "default", eager: true });

const source = (path: string) => {
  const text = SOURCES[path];
  if (text === undefined) throw new Error(`missing ${path}`);
  return text;
};

describe("one inset shell for both builds", () => {
  it("renders AppShell from the desktop and public apps, with no top header", () => {
    for (const app of ["../app/App.tsx", "../../../public/shell/PublicApp.tsx"]) {
      expect(source(app), app).toContain("<AppShell");
      expect(source(app), app).not.toMatch(/<header\b/);
    }
  });

  it("leaves no global header slot, lookup or portal behind", () => {
    const stale = /cal-header-portal|public-header-portal|projects-header-portal|headerPortalTarget|HeaderPortal\b|CalendarHeaderPortal|NotesHeaderPortal/;
    const offenders = [...Object.entries(SOURCES), ...Object.entries(STYLES)]
      .filter(([, text]) => stale.test(text))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it("keeps page toolbars inside the content panel", () => {
    for (const page of [
      "../../../shared/components/views/calendar/Calendar.tsx",
      "../../../shared/components/views/twitter/Twitter.tsx",
      "../../../shared/components/views/editorial/operators/content/Content.tsx",
    ]) {
      expect(source(page), page).toContain("<PageToolbar");
    }
    // Transcripts folds its search into the list's own column header row.
    expect(source("../../../shared/components/views/editorial/research/transcripts/Transcripts.tsx")).not.toContain("<PageToolbar");
    expect(source("../../../shared/components/views/editorial/research/transcripts/index/TranscriptIndex.tsx"))
      .toMatch(/className=\{`transcripts-cols[\s\S]*\{headerSearch\}\s*<\/div>/);
    expect(source("../../../shared/components/views/atlas/view/AtlasView.tsx")).toContain('className="atlas-head-regions"');
    expect(source("../../../public/notes/NotesPage.tsx")).toContain('className="notes-public-page am-edge-scroll"');
    expect(source("../../../shared/components/views/editorial/research/projects/Projects.tsx")).toContain("<ProjectWheel");
    expect(source("../../../shared/components/views/editorial/research/projects/ProjectWheelView.tsx")).toContain('aria-label="Browse projects"');
    // The toolbar row is handed down by the shell, never looked up by id.
    expect(source("../../../shared/components/shell/navigation/toolbar/PageToolbar.tsx")).not.toContain("getElementById");
    expect(source("../../../shared/components/shell/navigation/AppShell.tsx")).toContain("<PageToolbarProvider value={toolbar}>");
  });

  it("keeps Leadership's only page action inside its directory pane", () => {
    const leadership = source("../../../shared/components/views/editorial/operators/leadership/Leadership.tsx");
    expect(leadership).not.toContain("<PageToolbar");
    expect(leadership.indexOf('className="lead-directory"')).toBeLessThan(leadership.indexOf('className="am-btn lead-add-btn"'));
    expect(leadership.indexOf('className="am-btn lead-add-btn"')).toBeLessThan(leadership.indexOf('className="lead-directory-scroll"'));
  });
});

describe("refresh lives where it is specific", () => {
  it("drops the generic header refresh while the desktop keeps polling", () => {
    const app = source("../app/App.tsx");
    expect(app).not.toContain("IconRefresh");
    expect(app).not.toContain("handleRefresh");
    expect(source("../../dashboard/market/useDashboardPolling.ts")).toMatch(/setInterval\(\(\) => \{[\s\S]*doFetch\(ticker\)/);
  });

  it("keeps the manual X post fetch on the Twitter calendar's toolbar", () => {
    expect(source("../app/App.tsx")).toContain("onFetchNewPosts={integrations.twitter ? handleFetchNewPosts : undefined}");
    expect(source("../../../shared/components/views/calendar/grid/CalendarSurface.tsx")).toContain("onFetchNewPosts={onFetchNewPosts && (() => onFetchNewPosts(mode))}");
    const twitter = source("../../../shared/components/views/twitter/Twitter.tsx");
    expect(twitter).toMatch(/className="am-icon-btn tw-fetch-btn"[\s\S]*onClick=\{onFetchNewPosts\}/);
  });
});

describe("shared sidebar", () => {
  const sidebar = source("../../../shared/components/shell/navigation/sidebar/AppSidebar.tsx");
  const css = stylesheetSource("sidebar.css");

  it("carries the brand in its header and the market status at its foot", () => {
    expect(sidebar.indexOf("<AppBrand")).toBeGreaterThan(-1);
    expect(sidebar.indexOf("<AppBrand")).toBeLessThan(sidebar.indexOf('className="price-card"'));
    expect(sidebar.indexOf('className="sidebar-footer"')).toBeGreaterThan(sidebar.indexOf("</nav>"));
    expect(sidebar).toMatch(/market-dot \$\{marketOpen \? "open" : "closed"\}/);
  });

  it("keeps the quote next to the brand without a redundant company heading", () => {
    expect(sidebar).not.toMatch(/price-card-(ticker|company|logo|header)|United States Antimony Corporation/);
    expect(css).not.toMatch(/\.price-card-(ticker|company|logo|header)/);
  });

  it("keeps the rail widths", () => {
    expect(STYLES["../../../shared/styles/shell/base.css"]).toContain("--sidebar-width: 240px;");
    expect(css).toMatch(/\.sidebar\.collapsed\s*\{[^}]*width:\s*48px/);
    expect(STYLES["../../../shared/styles/shell/layout/layout.css"]).toMatch(/\.checklist-sidebar\s*\{[^}]*width:\s*292px/);
  });
});
