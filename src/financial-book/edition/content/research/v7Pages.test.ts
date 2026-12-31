import { describe, expect, it } from "vitest";
import { financialBookSnapshot } from "../../../../shared/data/financial-book";
import { BOOK_EDITION } from "../../../../shared/data/financial-book/schema/edition";
import { ANALYST_REPORTS } from "../../../../shared/data/financial-book/company/analystCoverage";
import { analystReportPageId, FINANCIAL_BOOK_IMAGES, FINANCIAL_BOOK_PAGES, REGISTER_PAGE_COUNT, REGISTER_ROWS_PER_PAGE, pagePosition, registerPageIndex, type FinancialBookPageId } from "../../state/config";
import { registerPage } from "./research";
import { renderPageSvg } from "../../../presentation/svg/renderPageSvg";
import { renderCoverSvg } from "../../../print/pages/front/cover";
import { ledgerName, REGISTER_LAYOUT } from "../../../print/pages/ownership/institutions";
import { LIGHT } from "../../../print/theme";
import { breakLines, measureText } from "../../../print/typeset";
import { marketCapGrowth } from "../../../print/pages/ownership/dilution";

const decode = (value: string) => value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const printText = (svg: string) => [...svg.matchAll(/<text\b[^>]*>(.*?)<\/text>/g)].map((match) => decode(match[1])).join(" ");
const render = (pageId: FinancialBookPageId, options: Partial<Parameters<typeof renderPageSvg>[0]> = {}) => renderPageSvg({ pageId, snapshot: financialBookSnapshot, logoDataUri: "data:image/jpeg;base64,AA==", ...options });
const registerPages = FINANCIAL_BOOK_PAGES.filter((page) => registerPageIndex(page.id) !== null);

describe("V7 pages", () => {
  it("paginates the complete register across whole spreads, every filer exactly once", () => {
    const rows = BOOK_EDITION.ownership.register.rows;
    expect(registerPages).toHaveLength(REGISTER_PAGE_COUNT);
    expect(REGISTER_PAGE_COUNT % 2).toBe(0);
    expect(REGISTER_PAGE_COUNT).toBe(Math.ceil(Math.ceil(rows.length / REGISTER_ROWS_PER_PAGE) / 2) * 2);
    expect(pagePosition(registerPages[0].id).side).toBe("left");
    const printed = registerPages.flatMap((page) => registerPage(registerPageIndex(page.id)!).rows);
    expect(printed.map((row) => row.cik)).toEqual(rows.map((row) => row.cik));
    for (const page of registerPages) {
      const svg = render(page.id), number = registerPageIndex(page.id)!;
      const slice = registerPage(number);
      expect(svg.match(/data-register-row="/g)).toHaveLength(slice.rows.length);
      for (const row of slice.rows) expect(svg).toContain(`>${row.shares.toLocaleString("en-US")}</text>`);
      // Dense and bare: no title block or footnotes; the running head names the ledger.
      expect(slice.rows.length).toBeLessThanOrEqual(REGISTER_ROWS_PER_PAGE);
      expect(svg).not.toContain('data-role="page-title"');
      expect(printText(svg)).toContain("13F REGISTER · Q2 2026");
      expect(printText(svg)).not.toMatch(/Amended report|counted once| OF 240/i);
      const lastBaseline = REGISTER_LAYOUT.firstRow + (slice.rows.length - 1) * REGISTER_LAYOUT.pitch;
      expect(lastBaseline + (slice.isLast ? 80 : 0)).toBeLessThan(3380);
    }
    expect(REGISTER_PAGE_COUNT).toBe(4);
    // New positions print in green; a full exit would print Closed in red.
    const first = render(registerPages[0].id);
    expect(first).toMatch(new RegExp(`fill="${LIGHT.gain}"[^>]*data-change="new">New<`));
    const last = render(registerPages[registerPages.length - 1].id);
    expect(printText(last)).toContain(`All ${rows.length} managers`);
    expect(printText(last)).toContain(BOOK_EDITION.ownership.latest.shares.toLocaleString("en-US"));
  });

  it("sets long filer names on one ledger line, never past the shares column", () => {
    for (const row of BOOK_EDITION.ownership.register.rows) {
      const fitted = ledgerName(row.name, 954, REGISTER_LAYOUT.size);
      expect(measureText(fitted.value, fitted.size, "sans")).toBeLessThanOrEqual(954 + .5);
    }
    expect(ledgerName("UBS AM, a distinct business unit of UBS ASSET MANAGEMENT AMERICAS LLC", 600).value).toMatch(/…$/);
  });

  it("summarises ownership from the 13F census and labels the fund add-on an estimate", () => {
    const text = printText(render("institutions-overview"));
    expect(text).toContain("60.2%");
    expect(text).toContain("240");
    expect(text).toContain("+33.1 pts");
    expect(text).toContain("+122");
    expect(text).toContain("13F + FUNDS EST.");
    expect(text).toContain("278 est. groups");
    expect(text).toContain("New 55");
    expect(text).toContain("Institutional owners (13F managers)");
    expect(text).not.toContain("Reporting 13F managers");
    expect(render("institutions-overview").match(/data-quarter="/g)).toHaveLength(40);
  });

  it("prints dilution and the share bridge from the SEC share count, buybacks never doubled", () => {
    const dilution = printText(render("cash-flow-dilution"));
    expect(dilution).toContain("149.47M");
    expect(dilution).toContain("+4.50%");
    expect(dilution).toContain("+25.39%");
    const bridge = render("cash-flow-share-bridge"), bridgeText = printText(bridge);
    expect(bridgeText).toContain("143,039,365");
    expect(bridgeText).toContain("149,471,369");
    expect(bridgeText).toContain("+6,782,585");
    expect(bridgeText).toContain("−350,581");
    // The staircase steps through every ledger quarter to the latest count, which the ledger marks.
    expect(bridge.match(/data-role="bridge-step"/g)).toHaveLength(8);
    expect(bridge).toContain('data-role="latest-outstanding"');
    expect(bridgeText).toContain("LATEST · JUNE 30, 2026");
    expect(bridge).not.toMatch(/data-bridge="(?:buyback|withheld)"/);
    expect(bridgeText).not.toMatch(/buyback/i);
    expect(bridgeText).toContain("no repurchase-program purchases");
    expect(bridge).toContain('data-series="capGrowth"');
    expect(bridge).toContain('data-series="shareGrowth"');
    const growth = marketCapGrowth();
    expect(growth[0]).toMatchObject({ periodEnd: "2023-12-31", session: "2023-12-29", capGrowth: 0, shareGrowth: 0 });
    expect(growth.at(-1)?.periodEnd).toBe("2026-06-30");
    expect(growth.at(-1)!.capGrowth).toBeCloseTo((149471369 * 7.26 / (107647317 * .25) - 1) * 100);
    expect(growth.at(-1)!.shareGrowth).toBeCloseTo((149471369 / 107647317 - 1) * 100);
  });

  it("charts price indicators as separate marks, never one spliced line", () => {
    const svg = render("market-prices");
    expect(svg.match(/data-series="argus-month"/g)).toHaveLength(6);
    expect(svg.match(/data-series="rotterdam-point"/g)).toHaveLength(2);
    // Annual averages print as figures, not as flat bars across the chart.
    expect(svg.match(/data-series="usgs-annual"/g)).toHaveLength(3);
    expect(svg).not.toMatch(/<path[^>]*data-series="usgs-annual"/);
    expect(printText(svg)).toMatch(/2023 \$5\.49 2024 \$10\.24 2025 \$25e/);
    // The customs proxy is one unbroken line: a single move, then line segments only.
    const proxy = /<path d="([^"]+)"[^>]*data-series="customs-proxy"/.exec(svg)![1];
    expect(proxy.match(/M/g)).toHaveLength(1);
    expect(svg.match(/data-thin-month="/g)).toHaveLength(BOOK_EDITION.prices.customsProxy.filter((row) => row.thin).length);
    // Export controls are labelled beneath the axis, never over the plot on a dashed line.
    for (const page of [svg, render("market-trade")]) {
      expect(page.match(/data-event="/g)).toHaveLength(BOOK_EDITION.prices.trade.exportControls.length);
      expect(page).not.toMatch(/stroke-dasharray="4 10"/);
    }
    const text = printText(svg);
    expect(text).toContain("Antimony Price Indicators");
    expect(text).not.toMatch(/\bspot price\b/i);
    expect(text).toContain("U.S. import unit value");
    const trade = render("market-trade");
    expect(trade).toMatch(/data-adversary="true"[^>]*>China 66%</);
    expect(printText(trade)).toContain("Mexico 86%");
  });

  it("opens the year with the company photograph and its dated developments, without a title", () => {
    const svg = render("company-overview"), text = printText(svg);
    expect(pagePosition("company-overview").page.tone).toBe("light");
    expect(text).not.toMatch(/Company in Focus|Operations, investment/i);
    expect(svg.match(/data-development="/g)).toHaveLength(BOOK_EDITION.developments.entries.length);
    for (const entry of BOOK_EDITION.developments.entries) {
      expect(text).toContain(entry.dateLabel);
      expect(text).toContain(entry.printed);
    }
  });

  it("puts the analyst report first page at the centre and four facts in one row beneath it", () => {
    for (const report of ANALYST_REPORTS) {
      const svg = render(analystReportPageId(report.id), { analystCovers: { [report.id]: "data:image/jpeg;base64,Aw==" } });
      expect(svg.match(/data-role="report-metric"/g)).toHaveLength(4);
      const text = printText(svg);
      expect(text).toContain("LENGTH");
      expect(text).toContain("PUBLISHED");
      expect(text).toContain("PRICE AT REPORT");
      expect(text).toContain(report.priceTargetUsd !== null ? "PRICE TARGET" : "FAIR VALUE");
      // The facts column is gone: no rating, type or analyst names beside the cover.
      expect(text).not.toMatch(/\bRATING\b|\bTYPE\b/);
      for (const name of report.analysts) expect(text).not.toContain(name);
      const cover = /<image x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg)!;
      expect(Number(cover[3])).toBeGreaterThan(1700);
    }
  });

  it("prints KPI rows on one line of four with labels that never wrap", () => {
    for (const pageId of ["income-statement", "cash-flow-statement", "cash-flow-dilution", "institutions-overview"] as const) {
      const svg = render(pageId);
      expect(svg.match(/data-role="key-figure"/g)).toHaveLength(4);
      const baselines = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*data-role="key-figure"/g)].map((match) => match[1]);
      expect(new Set(baselines).size).toBe(1);
    }
    expect(printText(render("income-statement"))).toContain("Diluted EPS");
    expect(printText(render("income-statement"))).not.toMatch(/reported as nil|Diluted earnings per share/);
    for (const heading of ["Revenue", "Gross", "Op. income", "Net", "OCF", "FCF"]) expect(breakLines(heading, 274, { size: 48, face: "sansBold" })).toHaveLength(1);
    // Statement group headings set on one line, and losses print in red.
    for (const pageId of ["income-statement", "cash-flow-statement"] as const) {
      const svg = render(pageId);
      expect(svg.match(/data-role="group-heading"/g)).toHaveLength(2);
      expect(printText(svg)).toMatch(/Three months ended September 30 Nine months ended September 30/);
      expect(svg).toMatch(new RegExp(`fill="${LIGHT.lossStrong}"[^>]*data-negative="true">\\(`));
    }
    const annual = render("historical-financials");
    expect(annual.match(/data-margin="gross"/g)).toHaveLength(6);
    expect(annual.match(/data-role="eps"/g)).toHaveLength(6);
  });

  it("rules the data pages beneath their titles", () => {
    for (const pageId of ["income-statement", "cash-flow-statement", "income-quarterly-chart", "income-quarterly-record", "cash-flow-quarterly-chart", "cash-flow-quarterly-record", "historical-financials", "historical-scale-chart", "historical-cash-chart", "cash-flow-dilution", "cash-flow-share-bridge", "market-united-states", "market-prices", "market-trade", "institutions-overview"] as FinancialBookPageId[]) {
      const svg = render(pageId);
      expect(svg, pageId).toContain('data-role="title-rule"');
      // One separator beneath the title: nothing else is ruled within 120 units of it.
      const rule = Number(/<path d="M[\d.]+ ([\d.]+)H[\d.]+"[^>]*data-role="title-rule"/.exec(svg)![1]);
      const others = [...svg.matchAll(/<path d="M[\d.]+ ([\d.]+)H[\d.]+" stroke="[^"]+" stroke-width="[\d.]+"(?: opacity="[\d.]+")?\/>/g)].map((match) => Number(match[1]));
      expect(others.filter((y) => y > rule && y < rule + 120), pageId).toEqual([]);
    }
  });

  it("frames the redacted Stibnite sign cleanly and keeps the NYSE listing display in frame", () => {
    const stibnite = FINANCIAL_BOOK_IMAGES.find((image) => image.id === "stibnite-hill-sign")!;
    expect(stibnite.requiredCrop![3]).toBeLessThanOrEqual(.555);
    expect(stibnite.frame?.fadeBottom).toBe(0);
    const nyse = FINANCIAL_BOOK_IMAGES.find((image) => image.id === "nyse-building")!;
    const [, top, , height] = nyse.compositionCrop!;
    // The UAMY display spans 53.5–75.5% of the photograph's height.
    expect(top).toBeLessThanOrEqual(.535);
    expect(top + height).toBeGreaterThanOrEqual(.76);
    expect(FINANCIAL_BOOK_IMAGES.find((image) => image.id === "radersburg")?.assignment).toBe("institutions-editorial");
  });

  it("prints a cover without the binder title, with the NYSE listing and the edition's year", () => {
    const svg = renderCoverSvg({ logoDataUri: "data:image/jpeg;base64,AA==", year: String(BOOK_EDITION.year) });
    expect(printText(svg)).not.toMatch(/Financial Research Binder|NYSE American/i);
    expect(printText(svg)).toContain("NYSE · UAMY");
    expect(svg).toContain('id="cover-year-label"');
  });
});
