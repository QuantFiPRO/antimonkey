import { BOOK_EDITION } from "../../../shared/data/financial-book/schema/edition";
import { ANALYST_REPORTS } from "../../../shared/data/financial-book/company/analystCoverage";
import { BOOK_ACTION_RECTS, PAGE_TEXTURE_SIZE, type BookPageAction, type PrintRect } from "../content/print/bookPrintConfig";

export interface FinancialBookChapter {
  id: string;
  label: string;
  tabLabel?: string;
  roman: string;
  /** Chapters sharing a section print one contents heading, with a row per year beneath it. */
  section?: { id: string; label: string; year: string };
  startSpread: number | null;
  status: "available" | "planned";
}

/**
 * Institutional register density: a dense ledger of sixty lines a page, ruled
 * every fifth line. The register's page count follows the edition's filer
 * population, rounded up to whole facing spreads, so another year's book
 * paginates itself.
 */
export const REGISTER_ROWS_PER_PAGE = 60;
const registerRows = BOOK_EDITION.ownership.register.rows.length;
export const REGISTER_PAGE_COUNT = Math.max(2, Math.ceil(Math.ceil(registerRows / REGISTER_ROWS_PER_PAGE) / 2) * 2);
export type RegisterPageId = `institutions-register-${number}`;

interface PageRecord<Id extends string = string> { id: Id; chapterId: string; title: string; tone: "dark" | "light" }

const FIXED_PAGES = [
  { id: "executive-index", chapterId: "opening", title: "Contents", tone: "dark" },
  { id: "company-overview", chapterId: "opening", title: "2026", tone: "light" },
  // One chapter per letter, newest first; each year has its own divider tab.
  { id: "shareholder-letter-2026-1", chapterId: "shareholder-letter-2026", title: "2026 letter, page 1", tone: "light" },
  { id: "shareholder-letter-2026-2", chapterId: "shareholder-letter-2026", title: "2026 letter, page 2", tone: "light" },
  { id: "shareholder-letter-2026-3", chapterId: "shareholder-letter-2026", title: "2026 letter, page 3", tone: "light" },
  { id: "shareholder-letter-2026-4", chapterId: "shareholder-letter-2026", title: "2026 letter, page 4", tone: "light" },
  { id: "shareholder-letter-1", chapterId: "shareholder-letter-2025", title: "2025 letter, page 1", tone: "light" },
  { id: "shareholder-letter-2", chapterId: "shareholder-letter-2025", title: "2025 letter, page 2", tone: "light" },
  { id: "shareholder-letter-3", chapterId: "shareholder-letter-2025", title: "2025 letter, page 3", tone: "light" },
  { id: "shareholder-letter-4", chapterId: "shareholder-letter-2025", title: "2025 letter, page 4", tone: "light" },
  // Front matter resumes after the letters: the Idaho agreement keeps the opening's running head.
  { id: "idaho-jv-agreement", chapterId: "opening", title: "Idaho Hydromet JV", tone: "light" },
  { id: "idaho-jv-terms", chapterId: "opening", title: "Agreement guide", tone: "light" },
  { id: "income-editorial", chapterId: "income-statement", title: "Income Statement", tone: "dark" },
  { id: "income-statement", chapterId: "income-statement", title: "Latest Quarter", tone: "light" },
  { id: "income-quarterly-chart", chapterId: "income-statement", title: "Quarterly Results", tone: "light" },
  { id: "income-quarterly-record", chapterId: "income-statement", title: "Quarterly Record", tone: "light" },
  { id: "cash-flow-editorial", chapterId: "cash-flow", title: "Cash Flow", tone: "dark" },
  { id: "cash-flow-statement", chapterId: "cash-flow", title: "Cash Flows", tone: "light" },
  { id: "cash-flow-quarterly-chart", chapterId: "cash-flow", title: "Quarterly Cash Flow", tone: "light" },
  { id: "cash-flow-quarterly-record", chapterId: "cash-flow", title: "Where the Cash Went", tone: "light" },
  { id: "cash-flow-dilution", chapterId: "cash-flow", title: "Dilution", tone: "light" },
  { id: "cash-flow-share-bridge", chapterId: "cash-flow", title: "Share Bridge", tone: "light" },
  { id: "historical-editorial", chapterId: "historical-financials", title: "Historical Financials", tone: "dark" },
  { id: "historical-financials", chapterId: "historical-financials", title: "Annual Record", tone: "light" },
  { id: "historical-scale-chart", chapterId: "historical-financials", title: "Scale & Profitability", tone: "light" },
  { id: "historical-cash-chart", chapterId: "historical-financials", title: "Cash & Investment", tone: "light" },
  { id: "market-editorial", chapterId: "antimony-market", title: "Global Antimony Market", tone: "dark" },
  { id: "antimony-market", chapterId: "antimony-market", title: "Mine Production", tone: "light" },
  { id: "market-reserves", chapterId: "antimony-market", title: "Reserves", tone: "light" },
  { id: "market-united-states", chapterId: "antimony-market", title: "Who Controls Supply", tone: "light" },
  { id: "market-prices", chapterId: "antimony-market", title: "Price Indicators", tone: "light" },
  { id: "market-trade", chapterId: "antimony-market", title: "Trade & Processing", tone: "light" },
  { id: "institutions-editorial", chapterId: "institutions", title: "Institutions", tone: "dark" },
  { id: "institutions-overview", chapterId: "institutions", title: "Institutional Ownership", tone: "light" },
  { id: "analyst-library", chapterId: "analyst-coverage", title: "Research Library", tone: "dark" },
] as const satisfies readonly PageRecord[];

export type FixedPageId = typeof FIXED_PAGES[number]["id"];
export type AnalystReportPageId = `analyst-report-${string}`;
export type FinancialBookPageId = FixedPageId | RegisterPageId | AnalystReportPageId;

/** Each supplied analyst report is its own page, in library order, after the research library. */
export const analystReportPageId = (reportId: string): AnalystReportPageId => `analyst-report-${reportId}`;
const ANALYST_REPORT_PAGES: readonly PageRecord<AnalystReportPageId>[] = ANALYST_REPORTS.map((report) => ({
  id: analystReportPageId(report.id), chapterId: "analyst-coverage", title: report.firm, tone: "light",
}));

/** The report a report page prints, or null for any other page. */
export function reportIdForPage(pageId: string): string | null {
  const match = /^analyst-report-(.+)$/.exec(pageId);
  return match && ANALYST_REPORTS.some((report) => report.id === match[1]) ? match[1] : null;
}

/** The register's ledger pages, inserted after the ownership overview. */
const REGISTER_PAGES: readonly PageRecord<RegisterPageId>[] = Array.from({ length: REGISTER_PAGE_COUNT }, (_, index) => ({
  id: `institutions-register-${index + 1}`, chapterId: "institutions", title: `Register ${index + 1}`, tone: "light",
}));

/**
 * One ordered list of printed pages is the binder. Spreads pair consecutive
 * pages; folios are positions in this list; every chapter begins on a
 * left-hand page. Chapters own contiguous runs, except the opening front
 * matter, which resumes after the letters. Nothing else may define page order.
 */
export const FINANCIAL_BOOK_PAGES: readonly PageRecord<FinancialBookPageId>[] = (() => {
  const at = FIXED_PAGES.findIndex((page) => page.id === "institutions-overview") + 1;
  return [...FIXED_PAGES.slice(0, at), ...REGISTER_PAGES, ...FIXED_PAGES.slice(at), ...ANALYST_REPORT_PAGES];
})();

/** Register page number (1-based) for a page id, or null. */
export function registerPageIndex(pageId: string): number | null {
  const match = /^institutions-register-(\d+)$/.exec(pageId);
  return match && Number(match[1]) >= 1 && Number(match[1]) <= REGISTER_PAGE_COUNT ? Number(match[1]) : null;
}

export type FinancialBookPageSide = "left" | "right";

const SHAREHOLDER_LETTERS = { id: "shareholder-letters", label: "Shareholder Letters" } as const;

const CHAPTER_DEFINITIONS: readonly Omit<FinancialBookChapter, "startSpread">[] = [
  { id: "opening", label: "Company Overview", tabLabel: "INDEX", roman: "", status: "available" },
  { id: "shareholder-letter-2026", label: "Shareholder Letters · 2026", tabLabel: "2026 LETTER", roman: "I", section: { ...SHAREHOLDER_LETTERS, year: "2026" }, status: "available" },
  { id: "shareholder-letter-2025", label: "Shareholder Letters · 2025", tabLabel: "2025 LETTER", roman: "I", section: { ...SHAREHOLDER_LETTERS, year: "2025" }, status: "available" },
  { id: "income-statement", label: "Income Statement", tabLabel: "INCOME", roman: "II", status: "available" },
  { id: "cash-flow", label: "Cash Flow", tabLabel: "CASH FLOW", roman: "III", status: "available" },
  { id: "historical-financials", label: "Historical Financials", tabLabel: "HISTORY", roman: "IV", status: "available" },
  { id: "antimony-market", label: "Global Antimony Market", tabLabel: "MARKET", roman: "V", status: "available" },
  // The tab abbreviates, as HISTORY and MARKET do; a twelve-letter label would print at half size.
  { id: "institutions", label: "Institutions", tabLabel: "OWNERSHIP", roman: "VI", status: "available" },
  { id: "analyst-coverage", label: "Analyst Coverage", tabLabel: "ANALYSTS", roman: "VII", status: "available" },
];

function chapterStartSpread(chapterId: string): number | null {
  const first = FINANCIAL_BOOK_PAGES.findIndex((page) => page.chapterId === chapterId);
  if (first < 0) return null;
  if (first % 2) throw new Error(`Chapter ${chapterId} must open on a left-hand page.`);
  return first / 2;
}

export const FINANCIAL_BOOK_CHAPTERS: readonly FinancialBookChapter[] = CHAPTER_DEFINITIONS.map((chapter) => ({
  ...chapter, startSpread: chapter.status === "available" ? chapterStartSpread(chapter.id) : null,
}));

export const AVAILABLE_CHAPTERS = FINANCIAL_BOOK_CHAPTERS.filter((chapter) => chapter.status === "available");

if (FINANCIAL_BOOK_PAGES.length % 2) throw new Error("A binder needs complete facing-page spreads.");

export const FINANCIAL_BOOK_SPREADS: readonly {
  id: string; chapterId: string; index: number; leftPageId: FinancialBookPageId; rightPageId: FinancialBookPageId; label: string;
}[] = Array.from({ length: FINANCIAL_BOOK_PAGES.length / 2 }, (_, index) => {
  const left = FINANCIAL_BOOK_PAGES[index * 2], right = FINANCIAL_BOOK_PAGES[index * 2 + 1];
  const chapter = CHAPTER_DEFINITIONS.find((entry) => entry.id === left.chapterId)!;
  return {
    id: `${left.chapterId}-${index}`, chapterId: left.chapterId, index, leftPageId: left.id, rightPageId: right.id,
    label: `${chapter.label}, pages ${index * 2 + 1}–${index * 2 + 2}`,
  };
});

/** Printed page facts shared by the print renderer, the scene and the semantic view. */
export function pagePosition(pageId: FinancialBookPageId) {
  const index = FINANCIAL_BOOK_PAGES.findIndex((page) => page.id === pageId);
  if (index < 0) throw new Error(`No physical page ${pageId}.`);
  const page = FINANCIAL_BOOK_PAGES[index];
  const chapterPages = FINANCIAL_BOOK_PAGES.filter((candidate) => candidate.chapterId === page.chapterId);
  const chapter = FINANCIAL_BOOK_CHAPTERS.find((entry) => entry.id === page.chapterId)!;
  const previous = FINANCIAL_BOOK_PAGES[index - 1], next = FINANCIAL_BOOK_PAGES[index + 1];
  return {
    page, chapter, folio: index + 1, totalPages: FINANCIAL_BOOK_PAGES.length,
    side: (index % 2 ? "right" : "left") as FinancialBookPageSide, spread: Math.floor(index / 2),
    pageInChapter: chapterPages.findIndex((candidate) => candidate.id === pageId) + 1, chapterPageCount: chapterPages.length,
    /** Only the outer corners of a spread turn: the right page forwards, the left page back. */
    previousSpread: index % 2 === 0 && index > 0 ? Math.floor(index / 2) - 1 : null,
    nextSpread: index % 2 === 1 && index < FINANCIAL_BOOK_PAGES.length - 1 ? Math.floor(index / 2) + 1 : null,
    previousChapter: previous && previous.chapterId !== page.chapterId ? FINANCIAL_BOOK_CHAPTERS.find((entry) => entry.id === previous.chapterId)! : null,
    nextChapter: next && next.chapterId !== page.chapterId ? FINANCIAL_BOOK_CHAPTERS.find((entry) => entry.id === next.chapterId)! : null,
  };
}

/** First and last printed folio of every available chapter, for the contents page. */
export function chapterFolios(chapterId: string): { first: number; last: number } {
  const folios = FINANCIAL_BOOK_PAGES.flatMap((page, index) => page.chapterId === chapterId ? [index + 1] : []);
  if (!folios.length) throw new Error(`Chapter ${chapterId} has no pages.`);
  return { first: folios[0], last: folios[folios.length - 1] };
}

/** Name the facing spread a turn reveals, keeping familiar chapter-boundary labels. */
export function pageTurnLabel(pageId: FinancialBookPageId, direction: "next" | "previous"): string {
  const position = pagePosition(pageId);
  const destination = direction === "next" ? position.nextSpread : position.previousSpread;
  if (destination === null) return "";
  const chapter = direction === "next" ? position.nextChapter : position.previousChapter;
  // "Contents" names only the contents spread; front matter elsewhere is named by its page.
  if (chapter?.id === "opening") return destination === 0 ? "Contents" : FINANCIAL_BOOK_PAGES[destination * 2].title;
  if (chapter) return `${chapter.roman} · ${chapter.tabLabel ?? chapter.label}`;
  return position.chapter.section
    ? `Pages ${destination * 2 + 1}–${destination * 2 + 2}`
    : FINANCIAL_BOOK_PAGES[destination * 2].title;
}

/**
 * The contents page prints available chapters only; planned work has no pages. A
 * section's first chapter carries the section heading, so its row is the taller
 * one: heading and year together are its hit area.
 */
export function bookIndexLayout(chapters: readonly FinancialBookChapter[] = FINANCIAL_BOOK_CHAPTERS) {
  const listed = chapters.filter((chapter) => chapter.status === "available" && chapter.id !== "opening");
  const rowGap = 160, yearGap = 130, above = 108, below = 48;
  let next = 1250;
  const rows = listed.map((chapter, index) => {
    const opensSection = !!chapter.section && listed[index - 1]?.section?.id !== chapter.section.id;
    const heading = opensSection ? next : null;
    const baseline = opensSection ? next + yearGap : next;
    const followsYear = !!chapter.section && !opensSection;
    const continues = !!chapter.section && listed[index + 1]?.section?.id === chapter.section.id;
    next = baseline + (continues ? yearGap : rowGap);
    const top = heading !== null ? heading - above : baseline - (followsYear ? yearGap - below - 4 : above);
    return { chapter, heading, baseline, top, height: baseline + below - top };
  });
  return { listed, rows };
}

/** Edge tabs keep one size until the sheet's edge is full, then share it. */
const TAB_PITCH = .0975, TAB_EDGE = .88;

export function chapterNavigation(chapters: readonly FinancialBookChapter[] = FINANCIAL_BOOK_CHAPTERS) {
  const available = chapters.filter((chapter) => chapter.status === "available" && chapter.startSpread !== null);
  const indexLayout = bookIndexLayout(chapters);
  const tabSpacing = Math.min(TAB_PITCH, TAB_EDGE / Math.max(1, available.length));
  return available.map((chapter, index) => {
    const row = indexLayout.rows.find((entry) => entry.chapter.id === chapter.id);
    return {
      ...chapter,
      tabY: 0.1 + index * tabSpacing,
      tabHeight: Math.min(.164, tabSpacing * .9),
      /** Sheet ownership, not tab order, controls stack height during a turn. */
      sheetIndex: chapter.startSpread!,
      indexRow: row ? { heading: row.heading, baseline: row.baseline } : null,
      indexRect: row ? {
        x: 250 / PAGE_TEXTURE_SIZE.width,
        y: row.top / PAGE_TEXTURE_SIZE.height,
        width: 2060 / PAGE_TEXTURE_SIZE.width,
        height: row.height / PAGE_TEXTURE_SIZE.height,
      } : null,
    };
  });
}

export function pageActions(pageId: FinancialBookPageId): { action: BookPageAction; rect: PrintRect; destination?: number }[] {
  const position = pagePosition(pageId);
  const actions: { action: BookPageAction; rect: PrintRect; destination?: number }[] = [];
  if (position.nextSpread !== null) actions.push({ action: "next", rect: BOOK_ACTION_RECTS.next, destination: position.nextSpread });
  if (position.previousSpread !== null) actions.push({ action: "previous", rect: BOOK_ACTION_RECTS.previous, destination: position.previousSpread });
  return actions;
}

export { PAGE_TEXTURE_SIZE, FINANCIAL_BOOK_GEOMETRY, punchHoles, type PrintRect, type BookPageAction, BOOK_ACTION_RECTS, COVER_CLOSE_CONTROL, type FinancialBookImage, FINANCIAL_BOOK_IMAGES, assertImageUsage } from "../content/print/bookPrintConfig";

/** @public The model builder and runtime asset verifier read this through importBookConfig. */
export { FINANCIAL_BOOK_BINDING } from "../content/print/bookPrintConfig";
