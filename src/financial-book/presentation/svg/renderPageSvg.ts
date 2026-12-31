import { shareholderLetter, shareholderLetter2026 } from "../../../shared/data/financial-book/company/shareholderLetter";
import { secShareholderLetter2026Pages, secShareholderLetterPages } from "../../edition/content/print/secLetterLayout";
import { FINANCIAL_BOOK_PAGES, PAGE_TEXTURE_SIZE, pagePosition, registerPageIndex, reportIdForPage, type FinancialBookPageId, type FixedPageId } from "../../edition/state/config";
import { LETTER_PRINT_LAYOUT } from "../../edition/content/print/letterLayout";
import { escapeXml } from "../../print/typeset";
import { binderHoles, definitions, pageFooter, paperBackground, palette, runningHead, textColumn } from "../../print/svg";
import { SERIF, TYPE } from "../../print/theme";
import type { PageContext, RenderPageOptions } from "../../print/pages/common";
import { analystLibraryPage, chapterOpener, companyOverviewPage, openingIndex } from "../../print/pages/front/editorial";
import { analystReportPage } from "../../print/pages/ownership/analysts";
import { idahoAgreementPage } from "../../print/pages/company/idahoAgreement";
import { privateLetterPage, secLetterPage } from "../../print/pages/front/letter";
import { cashFlowStatementPage, incomeStatementPage } from "../../print/pages/company/statements";
import { cashQuarterlyChart, historicalCashChart, historicalScaleChart, incomeQuarterlyChart } from "../../print/pages/markets/charts";
import { historicalRecordPage } from "../../print/pages/company/records";
import { cashQuarterlyRecord, incomeQuarterlyRecord } from "../../print/pages/company/quarterViews";
import { productionPage, reservesPage, unitedStatesPage } from "../../print/pages/markets/market";
import { pricesPage, tradePage } from "../../print/pages/markets/prices";
import { dilutionPage, shareBridgePage } from "../../print/pages/ownership/dilution";
import { institutionsOverviewPage, registerHeading, registerLedgerPage } from "../../print/pages/ownership/institutions";

export type { PagePhotograph, RenderPageOptions } from "../../print/pages/common";

const WIDTH = PAGE_TEXTURE_SIZE.width, HEIGHT = PAGE_TEXTURE_SIZE.height;

/** Print sizes are independent of raster resolution; semantic data remains available at any panel size. */
export const FINANCIAL_BOOK_TYPOGRAPHY = {
  figure: TYPE.figure,
  keyFigure: TYPE.keyFigure,
  rowLabel: TYPE.rowLabel,
  columnHeading: TYPE.columnHead,
  chartLabel: TYPE.axis,
  footnote: TYPE.note,
  source: TYPE.source,
  runningHead: TYPE.runningHead,
  letterBody: LETTER_PRINT_LAYOUT.bodySize,
  letterDisclosure: LETTER_PRINT_LAYOUT.disclosureSize,
} as const;

/** A projection estimate for code-level desktop checks, not a claim of visual/GPU acceptance. */
export function projectedPrintTypography(pageWidthPixels: number) {
  if (!Number.isFinite(pageWidthPixels) || pageWidthPixels <= 0) throw new Error("A positive physical page width is required.");
  return Object.fromEntries(Object.entries(FINANCIAL_BOOK_TYPOGRAPHY).map(([name, size]) => [name, size * pageWidthPixels / WIDTH])) as Record<keyof typeof FINANCIAL_BOOK_TYPOGRAPHY, number>;
}

function letterContent(context: PageContext) {
  const { options } = context;
  const pages = options.letterPages ?? secShareholderLetterPages();
  if (options.destination === "public" && pages.some((page) => page.treatment === "private-full-text")) throw new Error("Private supplied-PDF full text cannot be publicly redistributed without established permission.");
  const page = pages.find((entry) => entry.id === options.pageId);
  if (!page) throw new Error(`No shareholder-letter content for ${options.pageId}.`);
  const index = pages.indexOf(page);
  return page.treatment === "sec-exhibit-text" ? secLetterPage(context, shareholderLetter, page, index) : privateLetterPage(context, page, index);
}

/** The 2026 letter is the SEC text in both editions; no supplied facsimile exists. */
function letter2026Content(context: PageContext) {
  const pages = secShareholderLetter2026Pages(), index = pages.findIndex((entry) => entry.id === context.pageId);
  return secLetterPage(context, shareholderLetter2026, pages[index], index);
}

const RENDERERS: Record<FixedPageId, (context: PageContext) => string> = {
  "executive-index": openingIndex,
  "company-overview": companyOverviewPage,
  "shareholder-letter-2026-1": letter2026Content, "shareholder-letter-2026-2": letter2026Content, "shareholder-letter-2026-3": letter2026Content, "shareholder-letter-2026-4": letter2026Content,
  "shareholder-letter-1": letterContent, "shareholder-letter-2": letterContent, "shareholder-letter-3": letterContent, "shareholder-letter-4": letterContent,
  "income-editorial": chapterOpener, "income-statement": incomeStatementPage, "income-quarterly-chart": incomeQuarterlyChart, "income-quarterly-record": incomeQuarterlyRecord,
  "cash-flow-editorial": chapterOpener, "cash-flow-statement": cashFlowStatementPage, "cash-flow-quarterly-chart": cashQuarterlyChart, "cash-flow-quarterly-record": cashQuarterlyRecord,
  "cash-flow-dilution": dilutionPage, "cash-flow-share-bridge": shareBridgePage,
  "historical-editorial": chapterOpener, "historical-financials": historicalRecordPage, "historical-scale-chart": historicalScaleChart, "historical-cash-chart": historicalCashChart,
  "market-editorial": chapterOpener, "antimony-market": productionPage, "market-reserves": reservesPage, "market-united-states": unitedStatesPage,
  "market-prices": pricesPage, "market-trade": tradePage,
  "institutions-editorial": chapterOpener, "institutions-overview": institutionsOverviewPage,
  "analyst-library": analystLibraryPage,
  "idaho-jv-agreement": idahoAgreementPage, "idaho-jv-terms": idahoAgreementPage,
};

const rendererFor = (pageId: FinancialBookPageId) => registerPageIndex(pageId) !== null ? registerLedgerPage
  : reportIdForPage(pageId) !== null ? analystReportPage : RENDERERS[pageId as FixedPageId];

/** Pages whose own design carries the chapter title print only their folio. */
const FOLIO_ONLY = new Set<FinancialBookPageId>(["executive-index", "income-editorial", "cash-flow-editorial", "historical-editorial", "market-editorial", "institutions-editorial", "analyst-library"]);

/** Sharp vector print surfaces, regenerated from the bundled financial source without requests. */
export function renderPageSvg(options: RenderPageOptions): string {
  const record = FINANCIAL_BOOK_PAGES.find((page) => page.id === options.pageId);
  const renderer = record && rendererFor(record.id);
  if (!record || !renderer) throw new Error(`Unsupported financial book page: ${String(options.pageId)}`);
  const tone = record.tone, position = pagePosition(record.id);
  const context: PageContext = { options, pageId: record.id, tone, p: palette(tone), column: textColumn(record.id) };
  const letter = position.chapter.id === "shareholder-letter-2025" && options.destination !== "public" && (options.letterPages ?? secShareholderLetterPages()).some((page) => page.treatment === "private-full-text");
  const content = renderer(context);
  // The private letter prints its own folio at the foot, as the source has no running head.
  // Register pages carry no title block; the running head names the ledger.
  const head = letter ? "" : FOLIO_ONLY.has(record.id) ? runningHead(record.id, tone, { rule: false, heading: "" })
    : runningHead(record.id, tone, registerPageIndex(record.id) !== null ? { heading: registerHeading(position.chapter.roman) } : {});
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escapeXml(`${record.title}, page ${position.folio}`)}" data-page="${record.id}" data-folio="${position.folio}">`
    + definitions(tone, position.side) + paperBackground(tone, position.folio)
    + `<g font-family="${SERIF}" font-weight="400" fill="${context.p.ink}">${content}${head}</g>`
    + binderHoles(record.id, tone)
    + pageFooter(record.id, tone)
    + "</svg>";
}
