import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { financialBookSnapshot } from "../../../shared/data/financial-book";
import { AVAILABLE_CHAPTERS, FINANCIAL_BOOK_IMAGES, FINANCIAL_BOOK_PAGES, FINANCIAL_BOOK_SPREADS, assertImageUsage, chapterNavigation, type FinancialBookChapter } from "../state/config";
import { bookChangeLabel, buildAccessibleBook, buildCashFlowModel, buildHistoricalModel, buildStatementModel, formatBookValue } from "./content";
import { renderPageSvg } from "../../presentation/svg/renderPageSvg";
import { FinancialBookDetailedData } from "../../presentation/data/FinancialBookDetailedData";

/** Printed lines joined in reading order, so wrapped phrases can be asserted whole. */
const printed = (svg: string) => [...svg.matchAll(/<text [^>]*>(.*?)<\/text>/g)].map((match) => match[1].replace(/&amp;/g, "&")).join(" ");

describe("financial book print/data contract", () => {
  it("uses exact sourced values and preserves the reported zero EPS", () => {
    const statement = buildStatementModel(financialBookSnapshot, "quarterly", "q2_2026");
    expect(statement.period.key).toBe("q2_2026");
    expect(statement.chart).toHaveLength(26);
    expect(statement.rows.find((row) => row.key === "rev")?.current).toBe(7_925_601);
    expect(statement.rows.find((row) => row.key === "operatingExpenses")?.current).toBe(7_564_197);
    expect(statement.rows.find((row) => row.key === "eps")?.current).toBe(0);
    expect(statement.rows.find((row) => row.key === "eps")?.changePercent).toBeNull();
    expect(formatBookValue(0, "USD/shares")).toBe("$0.00");
    expect(formatBookValue(null)).toBe("—");
    expect(formatBookValue(-6_980_900)).toBe("(6.981)");
  });

  it("keeps interim annual presentation identified as YTD and compares matched quarters", () => {
    const statement = buildStatementModel(financialBookSnapshot, "annual", "y_2026");
    expect(statement.period.presentation).toBe("year-to-date");
    expect(statement.currentLabel).toContain("YTD");
    expect(statement.priorLabel).toContain("matched YTD");
    const priorExpenses = financialBookSnapshot.history.quarterly.filter((period) => /^q[123]_2025$/.test(period.key));
    expect(statement.rows.find((row) => row.key === "operatingExpenses")?.prior).toBe(priorExpenses.reduce((sum, period) => sum + period.operatingExpenses!, 0));
    expect(statement.rows.find((row) => row.key === "eps")?.prior).toBe(-0.03);
    expect(statement.rows.find((row) => row.key === "eps")?.current).toBe(-0.14);
    expect(statement.chart.every((point) => !point.label.includes("YTD"))).toBe(true);
  });

  it("uses a single available chapter configuration for tabs and index targets", () => {
    const navigation = chapterNavigation();
    expect(navigation.map((chapter) => chapter.id)).toEqual(AVAILABLE_CHAPTERS.map((chapter) => chapter.id));
    navigation.forEach((chapter) => expect(FINANCIAL_BOOK_SPREADS[chapter.startSpread!].chapterId).toBe(chapter.id));
    const svg = renderPageSvg({ pageId: "executive-index", snapshot: financialBookSnapshot });
    // The contents page lists every chapter except itself.
    expect(svg.match(/data-spread=/g)).toHaveLength(AVAILABLE_CHAPTERS.length - 1);
    expect(svg).not.toContain("data-spread=\"null\"");
    const extended: FinancialBookChapter[] = Array.from({ length: 12 }, (_, index) => ({ id: `chapter-${index}`, label: `Chapter ${index}`, roman: String(index + 1), startSpread: index, status: "available" }));
    const extendedNavigation = chapterNavigation(extended);
    expect(extendedNavigation).toHaveLength(12);
    extendedNavigation.slice(1).forEach((chapter, index) => expect(chapter.tabY - extendedNavigation[index].tabY).toBeGreaterThan(chapter.tabHeight));
    expect(extendedNavigation.every((chapter) => chapter.indexRect && chapter.indexRect.y + chapter.indexRect.height < 1)).toBe(true);
  });

  it("accepts owner-authorized photos while rejecting unknown permissions and an unredacted address", () => {
    expect(() => assertImageUsage(FINANCIAL_BOOK_IMAGES[1], "public")).not.toThrow();
    expect(() => assertImageUsage({ ...FINANCIAL_BOOK_IMAGES[1], publicDistributionAllowed: false }, "public")).toThrow("no verified public redistribution");
    const photo = { imageId: "stibnite-hill-sign", dataUri: "data:image/jpeg;base64,AA==", cropApplied: false };
    expect(() => renderPageSvg({ pageId: "income-editorial", snapshot: financialBookSnapshot, photo })).toThrow("Required address crop");
    expect(() => renderPageSvg({ pageId: "income-editorial", snapshot: financialBookSnapshot, photo: { ...photo, cropApplied: true }, destination: "public" })).not.toThrow();
    expect(() => renderPageSvg({ pageId: "executive-index", snapshot: financialBookSnapshot, photo })).toThrow("locked to the Thompson Falls");
  });

  it("produces dynamic SVG print content and equivalent structured detail without requests", () => {
    const svg = renderPageSvg({ pageId: "income-statement", snapshot: financialBookSnapshot, periodKey: "q3_2026" });
    expect(svg).toContain('width="2560" height="3584"');
    expect(svg).toContain("10.133");
    expect(svg).toContain("(5.983)");
    expect(svg).toContain("($0.06)");
    expect(svg).not.toContain(">187.4</text>");
    const detailed = buildAccessibleBook(financialBookSnapshot);
    expect(detailed.allReportedPeriods.quarterly.length).toBeGreaterThanOrEqual(26);
    expect(detailed.sources.length).toBeGreaterThan(0);
    const updated = structuredClone(financialBookSnapshot);
    updated.history.quarterly.find((period) => period.key === "q3_2026")!.values.rev = null;
    expect(buildStatementModel(updated, "quarterly", "q3_2026").rows[0].current).toBeNull();
    expect(renderPageSvg({ pageId: "income-statement", snapshot: updated, periodKey: "q3_2026" })).not.toContain(">10.133</text>");
  });

  it("uses signed sourced cash-flow figures and identifies derived quarter durations", () => {
    const cash = buildCashFlowModel(financialBookSnapshot, "quarterly", "q3_2026");
    expect(cash.rows.map((row) => [row.key, row.current])).toEqual([["ocf", -4_001_383], ["capex", -5_541_195], ["fcf", -9_542_578]]);
    expect(cash.derivedQuarter).toBe(true);
    expect(cash.sources.filter((source) => source.kind === "sec-filing").map((source) => source.publicationDate).sort()).toEqual(["2026-08-11", "2026-11-12"]);
    expect(cash.rows.every((row) => row.changePercent === null)).toBe(true);
    expect(cash.showChangeColumn).toBe(false);
    expect(cash.chart).toHaveLength(27);
    expect(cash.yearToDate?.values.fcf).toBe(-53_076_102);
    const svg = renderPageSvg({ pageId: "cash-flow-statement", snapshot: financialBookSnapshot, periodKey: "q3_2026" });
    expect(svg).toContain("(5.541)");
    // The derived third-quarter cash flows carry the evidence mark and its legend.
    expect(svg).toContain(">†</text>");
    expect(svg).toContain("Derived from published year-to-date statements.");
    // The definition of free cash flow lives in the detailed view, not as page filler.
    expect(printed(svg)).not.toContain("derived, not GAAP");
    const interim = buildCashFlowModel(financialBookSnapshot, "annual", "y_2026");
    expect(interim.currentLabel).toBe("2026 YTD");
    expect(interim.priorLabel).toContain("matched YTD");
    expect(interim.rows[0].prior).toBe(financialBookSnapshot.yearToDateComparatives.find((period) => period.periodEnd === "2025-09-30")?.values.ocf);
  });

  it("separates six completed annual years from the current unannualized YTD", () => {
    const history = buildHistoricalModel(financialBookSnapshot);
    expect(history.chart.map((point) => point.label)).toEqual(["2020", "2021", "2022", "2023", "2024", "2025"]);
    expect(history.chart[5].revenue).toBe(39_257_708);
    expect(history.chart[5].operatingIncome).toBe(-8_458_865);
    expect(history.chart[5].freeCashFlow).toBe(-37_499_478);
    expect(history.ytd?.label).toBe("2026 YTD");
    expect(history.chart.every((point) => point.publicationDate !== null)).toBe(true);
    const svg = renderPageSvg({ pageId: "historical-financials", snapshot: financialBookSnapshot });
    // The interim period stands apart under its own nine-month heading.
    expect(svg).toContain("NINE MONTHS ENDED SEPTEMBER 30");
    expect(svg).toContain(">9M 2026</text>");
    expect(svg).not.toContain(">6M 2026</text>");
    for (const point of history.chart) expect(svg).toContain(`>${formatBookValue(point.freeCashFlow)}</text>`);
    expect(renderPageSvg({ pageId: "historical-scale-chart", snapshot: financialBookSnapshot })).toContain("Scale &amp; Profitability");
    const cashChart = renderPageSvg({ pageId: "historical-cash-chart", snapshot: financialBookSnapshot });
    expect(cashChart).toContain("Cash &amp; Investment");
    // The dashed interim bar is labelled by its period, never annualized.
    expect(cashChart).toContain(">9M 2026</text>");
    expect(cashChart).toContain('stroke-dasharray="18 10"');
    expect(buildAccessibleBook(financialBookSnapshot).historical.chart).toEqual(history.chart);
  });

  it("keeps missing cash flow and zero distinct without drawing a fabricated bridge", () => {
    const missing = structuredClone(financialBookSnapshot);
    missing.history.quarterly[0].values.ocf = null;
    missing.history.quarterly[0].values.fcf = null;
    expect(buildCashFlowModel(missing).rows[0].current).toBeNull();
    expect(renderPageSvg({ pageId: "cash-flow-statement", snapshot: missing })).toMatch(/<g data-row="ocf">[\s\S]*?>—<\/text>/);
    // A missing quarter draws no bar; it is never bridged or shown as zero.
    expect(renderPageSvg({ pageId: "cash-flow-quarterly-chart", snapshot: missing }).match(/data-quarter="/g)).toHaveLength(53);
    missing.history.quarterly[0].values.ocf = 0;
    expect(buildCashFlowModel(missing).rows[0].current).toBe(0);
    expect(renderPageSvg({ pageId: "cash-flow-statement", snapshot: missing })).toContain(">0.000</text>");
  });

  it("prints the actual change: a percentage where meaningful, otherwise the dollar change", () => {
    expect(bookChangeLabel(7_925_601, 10_524_617)).toBe("−24.7%");
    expect(bookChangeLabel(-6_980_900, 20_000)).toBe("−$7.00M");
    expect(bookChangeLabel(-8_660_514, -628_000)).toBe("−$8.03M");
    expect(bookChangeLabel(1_000_000, 50_000)).toBe("+$0.95M");
    expect(bookChangeLabel(-500_000_000, 10_000)).toBe("−$500M");
    expect(bookChangeLabel(0, 0)).toBe("—");
    expect(bookChangeLabel(null, 5)).toBe("—");
  });

  it("anchors historical statement charts to the selected reporting period", () => {
    const statement = buildStatementModel(financialBookSnapshot, "quarterly", "q2_2025");
    expect(statement.chart[statement.chart.length - 1].key).toBe("q2_2025");
    const cashChart = buildCashFlowModel(financialBookSnapshot, "quarterly", "q2_2025").chart;
    expect(cashChart[cashChart.length - 1]?.key).toBe("q2_2025");
  });

  it("renders every completed spread and distinguishes official market estimates", () => {
    expect(FINANCIAL_BOOK_SPREADS).toHaveLength(FINANCIAL_BOOK_PAGES.length / 2);
    for (const spread of FINANCIAL_BOOK_SPREADS) for (const pageId of [spread.leftPageId, spread.rightPageId]) {
      const svg = renderPageSvg({ pageId, snapshot: financialBookSnapshot });
      expect(svg).toContain(`data-page="${pageId}"`);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
    const market = renderPageSvg({ pageId: "antimony-market", snapshot: financialBookSnapshot });
    expect(market).toContain("40,000e");
    expect(market).toContain("e  USGS estimate");
    expect(printed(market)).toContain("this is not zero");
    expect(renderPageSvg({ pageId: "market-reserves", snapshot: financialBookSnapshot })).toContain("&gt;2,000,000");
    expect(printed(renderPageSvg({ pageId: "market-united-states", snapshot: financialBookSnapshot }))).not.toContain("Rated processing capacity");
  });

  it("exposes the archival letter and exact source figures through the semantic WebGL alternative", () => {
    const detailed = buildAccessibleBook(financialBookSnapshot);
    const html = renderToStaticMarkup(createElement(FinancialBookDetailedData, { snapshot: financialBookSnapshot }));
    expect(detailed.shareholderLetter.date).toBe("2026-01-05");
    expect(html).toMatch(/dateTime="2026-01-05"/i);
    expect(html).toContain(detailed.shareholderLetter.source.url);
    expect(html).toContain("not current guidance or verified outcomes");
    expect(html).not.toContain("Editorial reading notes");
    expect(html).toContain("God Bless You and Happy New Year!");
    expect(html).toContain("cc: UAMY Board of Directors");
    // Both years are readable without the 3D view, newest first.
    expect(html).toMatch(/dateTime="2026-12-30"/i);
    expect(html).toContain("<h4>So What Do We Anticipate Is In Store For Calendar Year 2027?</h4>");
    expect(html.indexOf("As calendar year 2026 quickly")).toBeLessThan(html.indexOf("As calendar year 2025 has come"));
    expect(html.match(/Dear Shareholder:/g)).toHaveLength(2);
    expect(html).toContain("Gary C. Evans");
    expect(html).toContain("$7,925,601");
    expect(html).not.toContain(financialBookSnapshot.executiveSummary!.title);
    expect(html).not.toContain("candidate for a future chapter");
    expect(html).not.toContain("it is not embedded");
    expect(html).not.toContain("<canvas");
  });
});
