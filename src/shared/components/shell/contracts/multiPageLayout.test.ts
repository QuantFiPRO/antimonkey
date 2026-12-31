import { describe,expect,it } from "vitest";
import sidebar from "../navigation/sidebar/AppSidebar.tsx?raw";
import transcriptsEntry from "../../views/editorial/research/transcripts/Transcripts.tsx?raw";
import transcriptsPart1 from "../../views/editorial/research/transcripts/index/TranscriptIndex.tsx?raw";
import chartHeader from "../../charts/controls/header/ChartHeader.tsx?raw";
import desktopEntry from "../../../../desktop/shell/app/App.tsx?raw";
import desktopPart1 from "../../../../desktop/dashboard/DesktopDashboardView.tsx?raw";
import desktopPart2 from "../../../../desktop/dashboard/DashboardChartControls.tsx?raw";
import publicDashboardEntry from "../../../../public/markets/dashboard/PublicDashboard.tsx?raw";
import publicDashboardPart1 from "../../../../public/markets/dashboard/PublicDashboardView.tsx?raw";
import dayHook from "../../views/editorial/research/transcripts/index/useTranscriptDay.ts?raw";
import chartControls from "../../charts/controls/ChartControls.tsx?raw";
import { stylesheetSource } from "../../../styles/shell/stylesheetSource";




const publicDashboard = [publicDashboardEntry, publicDashboardPart1].join("\n");
const desktop = [desktopEntry, desktopPart1, desktopPart2].join("\n");
const transcripts = [transcriptsEntry, transcriptsPart1].join("\n");
const sidebarCss = stylesheetSource("sidebar.css");

const transcriptsCss = stylesheetSource("transcripts.css");
const dashboardCss = stylesheetSource("dashboard.css");

describe("shared Dashboard measured layout", () => {
  it("uses measured intrinsic toolbar width and actual plot insets in both builds", () => {
    for (const source of [desktop, publicDashboard]) {
      expect(source).toContain("<ChartHeader plotInsets={chartInsets");
      expect(source).toContain("<ChartControls");
      expect(source).toContain("onPlotInsets={setChartInsets}");
    }
    expect(chartControls).toContain("chart-controls-content");
    expect(chartHeader).toContain("content.getBoundingClientRect().width");
    expect(chartHeader).toContain("plotRect.width - plotInsets.left - plotInsets.right");
  });
  it("observes dynamic widths with one coalesced frame and cancels it on unmount", () => {
    expect(chartHeader).toContain("new ResizeObserver(schedule)");
    expect(chartHeader).toContain("if (frame === null && !disposed)");
    expect(chartHeader).toContain("observer.disconnect()");
    expect(chartHeader).toContain("cancelAnimationFrame(frame)");
  });
  it("keeps the drawing properties popup aligned with the measured toolbar offset", () => {
    expect(dashboardCss).toMatch(/\[data-toolbar-center="plot"\] \.annotation-toolbar-slot \{\s*transform: translateX\(var\(--chart-toolbar-offset/);
  });
});

describe("Transcripts age column and refresh", () => {
  it("places Days Ago between Date and Stock Price in normal and search grids", () => {
    expect(transcripts).toMatch(/<span[^>]*>Date<\/span>\s*<span[^>]*>Days Ago<\/span>\s*<span[^>]*>Stock Price<\/span>/);
    expect(transcriptsCss).toContain("92px 68px 72px minmax(0, 1fr) var(--transcript-length);");
    expect(transcriptsCss).toContain("92px 68px 72px minmax(0, 1fr) var(--transcript-length) 72px;");
    expect(transcripts).toContain('transcripts-grid am-edge-scroll${isSearching ? " has-hits"');
  });
  it("places 52W between price and title and highlights logical columns", () => {
    expect(transcripts).toMatch(/>Stock Price<\/span>\s*<span[^>]*transcript-52w-heading[^>]*>52W<\/span>\s*<span[^>]*>Transcript Title<\/span>/);
    for (const key of ["date", "days", "price", "52w", "title", "length", "matches"]) {
      expect(transcriptsCss).toContain(`:has([data-transcript-column="${key}"]:hover) [data-transcript-column="${key}"]`);
      expect(transcripts.match(new RegExp(`data-transcript-column="${key}"`, "g"))?.length).toBeGreaterThanOrEqual(2);
    }
  });
  it("keeps column headings on one line", () => {
    expect(transcriptsCss).toMatch(/\.transcripts-cols > span \{[^}]*white-space: nowrap;/);
  });
  it("renders the same length bar, label and count on every row, Source References included", () => {
    expect(transcripts).not.toContain("{t.length > 0 && (");
    expect(transcripts).not.toMatch(/linked|Linked/);
    expect(transcripts).toContain("const words = transcriptWordCount(t);");
    expect(transcriptsCss).toMatch(/\.transcript-word-bar \{[^}]*height: 6px;/);
  });
  it("refreshes the current day on minute boundaries and on foregrounding", () => {
    expect(dayHook).toContain("60_000 - Date.now() % 60_000 + 25");
    for (const event of ["focus", "visibilitychange"]) {
      expect(dayHook).toContain(`addEventListener("${event}", refresh)`);
      expect(dayHook).toContain(`removeEventListener("${event}", refresh)`);
    }
    expect(dayHook).toContain("clearTimeout(timer)");
  });
});

describe("sidebar keeps navigation usable on short screens", () => {
  it("retains the brand and quote while removing company heading and reserved space", () => {
    expect(sidebar).toContain("<AppBrand");
    expect(sidebar).toContain("price-card-price-row");
    expect(sidebar).not.toMatch(/price-card-(ticker|company|header|logo)|United States Antimony/);
    expect(sidebarCss).not.toMatch(/\.price-card-(ticker|company|header|logo)/);
  });
  it("preserves expanded and collapsed button heights while navigation scrolls", () => {
    expect(sidebarCss).toMatch(/\.nav-btn \{[^}]*min-height: 30px;[^}]*flex: 0 0 30px;/);
    expect(sidebarCss).toMatch(/\.sidebar\.collapsed \.nav-btn \{[^}]*min-height: 32px;[^}]*flex-basis: 32px;/);
    expect(sidebarCss).toMatch(/\.sidebar-nav \{[^}]*min-height: 0;[^}]*overflow-y: auto;/);
    expect(sidebarCss).toMatch(/\.sidebar-foot \{[^}]*flex-shrink: 0;/);
    expect(sidebar.indexOf('className="sidebar-footer"')).toBeGreaterThan(sidebar.indexOf("</nav>"));
    expect(sidebarCss).toContain("@media (max-height: 740px)");
  });
});
