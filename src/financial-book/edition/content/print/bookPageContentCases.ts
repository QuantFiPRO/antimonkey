import { expect,it } from "vitest";
import { financialBookSnapshot } from "../../../../shared/data/financial-book";
import { antimonyMarketSnapshot,marketFactDisplay } from "../../../../shared/data/financial-book/market/market";
import { SUPPLY_CONTROL } from "../../../../shared/data/financial-book/market/supplyControl";
import { analystReportPageId, chapterNavigation, FINANCIAL_BOOK_PAGES, pagePosition } from "../../state/config";
import { buildInterimStatement,buildQuarterlyMatrix,buildQuarterlySeries,formatBookValue } from "../content";
import { ANALYST_REPORTS } from "../../../../shared/data/financial-book/company/analystCoverage";
import { projectedPrintTypography,renderPageSvg } from "../../../presentation/svg/renderPageSvg";
import type * as PrintHelpers from "../../../presentation/svg/renderPageSvg.test";

export function testPrintedBookContent({ printText, render, analystCovers }: Pick<typeof PrintHelpers, "printText" | "render" | "analystCovers">) {
  it("prints the interim statement in 10-Q columns with every reported figure and an honest change", () => {
    const model = buildInterimStatement(financialBookSnapshot, "income");
    const svg = render("income-statement"), text = printText(svg);
    expect(text).toContain("Q3 2026");
    expect(text).not.toMatch(/Second Quarter|unaudited|n\/m|Losses in parentheses/i);
    expect(text).toContain("Three months ended September 30");
    expect(text).toContain("Nine months ended September 30");
    for (const row of model.rows) {
      const block = svg.match(new RegExp(`<g data-row="${row.key}">([\\s\\S]*?)</g>`))?.[1];
      expect(block, `missing ${row.key}`).toBeDefined();
      for (const value of [row.quarter, row.priorQuarter, row.ytd, row.priorYtd]) expect(printText(block!)).toContain(formatBookValue(value, row.unit));
    }
    // A loss against a profit prints the actual dollar change, never "n/m".
    expect(model.rows.find((row) => row.key === "oi")?.quarterChange).toBe("−$1.07M");
    expect(text).toContain("−$1.07M y/y");
    expect(text).toContain("+16.5% y/y");
    expect(svg).toContain('font-variant-numeric="tabular-nums lining-nums"');
  });

  it("charts all 27 quarters per panel and keeps every exact quarterly value on the facing record", () => {
    const chart = render("income-quarterly-chart");
    expect(chart.match(/data-quarter="/g)).toHaveLength(54);
    expect(printText(chart)).not.toMatch(/Every reported quarter|Latest quarter in black|Losses below the line|face this page/i);
    const record = printText(render("income-quarterly-record"));
    for (const key of ["rev", "ni"] as const) {
      for (const row of buildQuarterlyMatrix(financialBookSnapshot, key).rows) {
        for (const cell of row.quarters) if (cell.period) expect(record).toContain(formatBookValue(cell.value));
        if (row.fiscalYear) expect(record).toContain(formatBookValue(row.fiscalYear.value));
        if (row.yearToDate) expect(record).toContain(`${row.yearToDate.months}M ${formatBookValue(row.yearToDate.value)}`);
      }
    }
    // The cash page adds every quarter's free cash flow from 2020 and splits each year.
    const cashSvg = render("cash-flow-quarterly-record"), cash = printText(cashSvg);
    expect(cash).toContain("Where the Cash Went");
    expect(cashSvg).toContain('data-series="cumulative-fcf"');
    const quarters = buildQuarterlySeries(financialBookSnapshot, ["fcf"]);
    expect(quarters.every((entry) => entry.values.fcf !== null)).toBe(true);
    expect(cash).toContain(formatBookValue(quarters.reduce((sum, entry) => sum + entry.values.fcf!, 0)));
    for (const period of financialBookSnapshot.history.annual.filter((entry) => entry.key >= "y_2020")) expect(cash).toContain(formatBookValue(period.values.fcf));
    expect(cashSvg.match(/data-split="fcf"/g)).toHaveLength(financialBookSnapshot.history.annual.filter((entry) => entry.key >= "y_2020").length);
    // The research-database mark and its legend live in the detailed view only.
    expect(cash).not.toContain("‡");
    expect(cash).not.toMatch(/Operating and free cash flow, every reported quarter|\(derived\)|Sources:/);
  });

  it("prints the complete USGS producer ranking with estimates, withheld and lower-bound semantics", () => {
    const production = printText(render("antimony-market"));
    for (const country of antimonyMarketSnapshot.worldMine.countries) {
      expect(production).toContain(country.country);
      if (country.production2025.status === "published-number") expect(production).toContain(`${marketFactDisplay(country.production2025)}${country.production2025.estimated ? "e" : ""}`);
    }
    expect(production).toContain("Withheld");
    expect(production).toContain("this is not zero");
    expect(production).toContain("Excluded from the world total.");
    expect(printText(render("market-reserves"))).toContain(">2,000,000");
    expect(printText(render("market-united-states"))).toContain("91e%");
    // Foreign adversaries (15 CFR 791.4) print in red wherever named; no source blocks or sublabels.
    for (const pageId of ["antimony-market", "market-reserves", "market-united-states"] as const) {
      const svg = render(pageId);
      expect(svg).toMatch(/data-adversary="true"[^>]*>China</);
      expect(printText(svg)).not.toMatch(/Source:|Economically recoverable|Production, trade and consumption|Bolivia team/i);
    }
    expect(render("antimony-market")).toMatch(/data-adversary="true"[^>]*>Russia</);
  });

  it("draws the supply page as charts that still carry every printed figure", () => {
    // Who controls supply: every USGS producer as a tile or a named "other", both EU stages, U.S. reliance by year.
    const supply = render("market-united-states"), supplyText = printText(supply);
    expect(supplyText).toContain("Who Controls Supply");
    for (const country of antimonyMarketSnapshot.worldMine.countries.filter((entry) => (entry.production2025.value ?? 0) > 0)) {
      expect(supplyText).toContain(`${country.country} ${marketFactDisplay(country.production2025)}${country.production2025.estimated ? "e" : ""}`);
    }
    expect(supply).toMatch(/data-tile="china"[^>]*data-adversary="true"/);
    expect(supply).toMatch(/data-tile="russia"[^>]*data-adversary="true"/);
    for (const share of [...SUPPLY_CONTROL.extraction, ...SUPPLY_CONTROL.processing]) expect(supplyText).toContain(`${share.country} ${share.percent.toFixed(1)}%`);
    expect(supplyText).toContain("Processing combines antimony metal and oxide.");
    for (const entry of antimonyMarketSnapshot.unitedStates.history) {
      expect(supplyText).toContain(`${marketFactDisplay(entry.netImportReliance)}${entry.netImportReliance.estimated ? "e" : ""}%`);
    }
  });

  it("sizes meaningful type for the desktop Financials panel", () => {
    // A 1920 × 1080 desktop shows a page about 640 CSS px wide; 1280 × 800 about 450.
    const panel = projectedPrintTypography(640), ordinary = projectedPrintTypography(450);
    expect(panel.letterBody).toBeGreaterThanOrEqual(13.5);
    expect(panel.figure).toBeGreaterThanOrEqual(18);
    expect(ordinary.figure).toBeGreaterThanOrEqual(13.4);
    expect(ordinary.rowLabel).toBeGreaterThanOrEqual(12.4);
    expect(ordinary.chartLabel).toBeGreaterThanOrEqual(10.4);
    expect(() => projectedPrintTypography(0)).toThrow("positive physical page width");
  });

  it("prints the contents with authentic branding and clickable rows for every available chapter", () => {
    const svg = render("executive-index");
    expect(svg.match(/>United States Antimony Corporation<\/text>/g)).toHaveLength(1);
    expect(svg).toContain('id="usac-authentic-logo"');
    expect(svg).toContain(`viewBox="100 305 1285 275"`);
    for (const chapter of chapterNavigation().filter((entry) => entry.indexRect)) expect(svg).toContain(`id="index-${chapter.id}"`);
    expect(printText(svg)).toContain("Analyst Coverage");
    expect(printText(svg)).toContain("Institutions");
    expect(svg).not.toMatch(/Corporate Milestones|TEXT &amp; SOURCES/);
    const overview = printText(render("company-overview"));
    expect(overview).not.toMatch(/Supplied company photograph|event date unverified|Dated developments|not current guidance/i);
    expect(() => renderPageSvg({ pageId: "executive-index", snapshot: financialBookSnapshot, logoDataUri: "https://example.com/fictional-logo.png" })).toThrow("embedded raster");
  });

  it("opens chapters without photograph captions or descriptive sublabels", () => {
    for (const pageId of ["income-editorial", "cash-flow-editorial", "historical-editorial", "market-editorial"] as const) {
      expect(printText(render(pageId))).not.toMatch(/unverified|address excluded|Completed fiscal years|Bolivia team|Results for the latest/i);
    }
    const annual = printText(render("historical-financials"));
    expect(annual).toContain("Annual Record");
    expect(annual).not.toMatch(/Six-Year Record|Results and cash ?flows by fiscal year/i);
  });

  it("prints the analyst library as an index to one page per report, with private covers on the desktop only", () => {
    const library = render("analyst-library", "desktop");
    // Every row names and links the report's own page; nothing is "selected".
    for (const report of ANALYST_REPORTS) {
      const position = pagePosition(analystReportPageId(report.id));
      expect(library).toContain(`id="analyst-row-${report.id}" data-report="${report.id}" data-spread="${position.spread}"`);
      expect(printText(library)).toContain(`page ${position.folio}`);
    }
    expect(library).not.toContain('data-role="selected-report"');
    // The reports follow the library in order, so the next-page corner reads straight through them.
    const order = FINANCIAL_BOOK_PAGES.map((page) => page.id);
    expect(order.slice(order.indexOf("analyst-library") + 1)).toEqual(ANALYST_REPORTS.map((report) => analystReportPageId(report.id)));
    const covered = render(analystReportPageId("texas-capital"), "desktop");
    expect(covered).toContain(`href="${analystCovers["texas-capital"]}"`);
    expect(printText(covered)).toContain("$9.50");
    // A report without a supplied cover, and every public page, prints only its bibliographic card.
    expect(render(analystReportPageId("william-blair"), "desktop")).not.toContain("<image");
    expect(printText(render(analystReportPageId("william-blair"), "desktop"))).toMatch(/fair value/i);
    expect(render(analystReportPageId("texas-capital"), "public")).not.toContain("<image");
  });
}
