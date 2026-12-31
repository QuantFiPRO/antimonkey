import { testPrintedBookContent } from "../../edition/content/print/bookPageContentCases";
import { describe,expect,it } from "vitest";
import { financialBookSnapshot } from "../../../shared/data/financial-book";
import { shareholderLetter,shareholderLetter2026 } from "../../../shared/data/financial-book/company/shareholderLetter";
import { SEC_LETTER_2026_BLOCKS } from "../../../shared/data/financial-book/company/shareholderLetter2026SecText";
import { SEC_LETTER_BLOCKS } from "../../../shared/data/financial-book/company/shareholderLetterSecText";
import { ANALYST_REPORTS } from "../../../shared/data/financial-book/company/analystCoverage";
import { chapterFolios,chapterNavigation,FINANCIAL_BOOK_PAGES,FINANCIAL_BOOK_SPREADS,pagePosition,punchHoles,REGISTER_PAGE_COUNT,type FinancialBookPageId } from "../../edition/state/config";
import { LETTER_PRINT_LAYOUT } from "../../edition/content/print/letterLayout";
import { FOOTER_TOP } from "../../print/theme";
import { renderPageSvg } from "./renderPageSvg";
import { measureText } from "../../print/typeset";
import type { PrintFace } from "../../print/fontMetrics";
import { testTimeout } from "../../../shared/support/lib/testTimeout";

const logoDataUri = "data:image/jpeg;base64,AA==";
const letterheadDataUri = "data:image/png;base64,AQ==";
const signatureDataUri = "data:image/png;base64,Ag==";
export const analystCovers = { "texas-capital": "data:image/jpeg;base64,Aw==" };
const decode = (value: string) => value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
export const printText = (svg: string) => [...svg.matchAll(/<text\b[^>]*>(.*?)<\/text>/g)].map((match) => decode(match[1])).join(" ");
export const render = (pageId: FinancialBookPageId, edition: "desktop" | "public" = "desktop") => renderPageSvg({
  pageId, snapshot: financialBookSnapshot, logoDataUri, letterheadDataUri: edition === "desktop" ? letterheadDataUri : undefined,
  signatureDataUri: edition === "desktop" ? signatureDataUri : undefined,
  destination: edition === "desktop" ? "local-preview" : "public",
  analystCovers: edition === "desktop" ? analystCovers : undefined,
});

interface PrintedText { text: string; x0: number; x1: number; top: number; baseline: number; size: number; inFooter: boolean }
/** Every printed glyph run with its measured extent, using the same metrics as the typesetter. */
function printedTexts(svg: string): PrintedText[] {
  const footerStart = svg.indexOf('<g id="binder-holes"');
  return [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-size="([\d.]+)"([^>]*)>(.*?)<\/text>/g)].map((match) => {
    const [, x, y, size, attributes, body] = match;
    const value = decode(body);
    const face: PrintFace = attributes.includes("Calibri") ? attributes.includes('font-style="italic"') ? "letterAltItalic" : "letterAlt"
      : attributes.startsWith(' font-family="Arial') ? "letter"
        : attributes.includes("Segoe")
          ? attributes.includes('font-weight="700"') ? "sansBold" : attributes.includes('font-weight="600"') ? "sansSemibold" : "sans"
          : attributes.includes('font-style="italic"') ? "serifItalic" : attributes.includes('font-weight="700"') ? "serifBold" : "serif";
    const spacing = Number(/letter-spacing="([\d.]+)"/.exec(attributes)?.[1] ?? 0);
    const wordSpacing = Number(/word-spacing="([\d.-]+)"/.exec(attributes)?.[1] ?? 0);
    const width = measureText(value, Number(size), face, spacing) + wordSpacing * (value.split(" ").length - 1);
    const anchor = /text-anchor="(\w+)"/.exec(attributes)?.[1] ?? "start";
    const x0 = anchor === "end" ? Number(x) - width : anchor === "middle" ? Number(x) - width / 2 : Number(x);
    return { text: value, x0, x1: x0 + width, top: Number(y) - Number(size) * .72, baseline: Number(y), size: Number(size), inFooter: (match.index ?? 0) > footerStart };
  }).filter((entry) => entry.text.trim());
}

describe("V7 research binder print", () => {
  it("numbers every printed page by binder folio, never by spread index", () => {
    // Thirty-five composed pages, one page per analyst report, and the register, which paginates from the edition's filers.
    const pages = 35 + ANALYST_REPORTS.length + REGISTER_PAGE_COUNT;
    expect(FINANCIAL_BOOK_PAGES).toHaveLength(pages);
    expect(FINANCIAL_BOOK_SPREADS).toHaveLength(pages / 2);
    for (const edition of ["desktop", "public"] as const) for (const [index, page] of FINANCIAL_BOOK_PAGES.entries()) {
      const svg = render(page.id, edition), position = pagePosition(page.id);
      expect(position.folio).toBe(index + 1);
      expect(svg).toContain(`id="folio" data-folio="${index + 1}"`);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
    const contents = printText(render("executive-index"));
    for (const chapter of chapterNavigation().filter((entry) => entry.indexRect)) {
      const folios = chapterFolios(chapter.id);
      expect(contents).toContain(`${folios.first}–${folios.last}`);
      expect(FINANCIAL_BOOK_SPREADS[chapter.startSpread!].leftPageId).toBe(FINANCIAL_BOOK_PAGES[folios.first - 1].id);
    }
  });

  it("prints page-turn corners chapter-aware, only where a turn exists, at the scene's hit areas", () => {
    for (const page of FINANCIAL_BOOK_PAGES) {
      const svg = render(page.id), position = pagePosition(page.id);
      expect(svg.includes('id="action-next"')).toBe(position.nextSpread !== null);
      expect(svg.includes('id="action-previous"')).toBe(position.previousSpread !== null);
      // Closing lives on the hardcover; the folio has no competing control.
      expect(svg).not.toContain('id="close-book"');
      // Provenance lives in the detailed view; no page prints a sources control.
      expect(svg).not.toContain("action-detailed-data");
      expect(printText(svg).toUpperCase()).not.toMatch(/TEXT & SOURCES|SOURCES?:/);
      // Front matter after the letters is named by its page; every other chapter by its tab.
      if (position.nextChapter?.id === "opening") expect(printText(svg)).toContain(FINANCIAL_BOOK_PAGES[position.nextSpread! * 2].title.toUpperCase());
      else if (position.nextChapter) expect(printText(svg)).toContain(`${position.nextChapter.roman} · ${position.nextChapter.tabLabel}`.toUpperCase());
      else if (position.nextSpread !== null) expect(printText(svg)).toContain(position.chapter.section ? `PAGES ${position.nextSpread * 2 + 1}–${position.nextSpread * 2 + 2}` : FINANCIAL_BOOK_PAGES[position.nextSpread * 2].title.toUpperCase());
      if (position.previousSpread !== null && !position.previousChapter) expect(printText(svg)).toContain(position.chapter.section ? `PAGES ${position.previousSpread * 2 + 1}–${position.previousSpread * 2 + 2}` : FINANCIAL_BOOK_PAGES[position.previousSpread * 2].title.toUpperCase());
    }
    expect(render("executive-index")).not.toContain('id="action-previous"');
    expect(render(FINANCIAL_BOOK_PAGES[FINANCIAL_BOOK_PAGES.length - 1].id)).not.toContain('id="action-next"');
    expect(printText(render("shareholder-letter-2026-1"))).toContain("CONTENTS");
  });

  it("punches three binder holes on every page exactly where the rings pass", () => {
    for (const page of FINANCIAL_BOOK_PAGES) {
      const svg = render(page.id), side = pagePosition(page.id).side;
      for (const hole of punchHoles(side)) expect(svg).toContain(`cx="${Math.round(hole.x * 10) / 10}" cy="${Math.round(hole.y * 10) / 10}" r="${Math.round(hole.radius * 10) / 10}"`);
      // Holes sit in the gutter margin, clear of every text run.
      const gutter = side === "right" ? (entry: PrintedText) => entry.x0 < 200 : (entry: PrintedText) => entry.x1 > 2360;
      expect(printedTexts(svg).filter((entry) => !entry.inFooter && entry.top < 3300 && entry.baseline > 300).filter(gutter).map((entry) => entry.text)).toEqual([]);
    }
  });

  it("keeps every page's type on the sheet, clear of the footer band and free of collisions in both editions", () => {
    for (const edition of ["desktop", "public"] as const) for (const page of FINANCIAL_BOOK_PAGES) {
      const texts = printedTexts(render(page.id, edition));
      for (const entry of texts) {
        expect(entry.x0, `${edition}/${page.id} "${entry.text}" starts off the sheet`).toBeGreaterThan(120);
        expect(entry.x1, `${edition}/${page.id} "${entry.text}" runs off the sheet`).toBeLessThan(2440);
        if (!entry.inFooter && entry.text !== String(pagePosition(page.id).folio)) expect(entry.baseline, `${edition}/${page.id} "${entry.text}" enters the footer band`).toBeLessThan(FOOTER_TOP);
      }
      const content = texts.filter((entry) => !entry.inFooter);
      for (let a = 0; a < content.length; a++) for (let b = a + 1; b < content.length; b++) {
        const first = content[a], second = content[b];
        const overlapX = Math.min(first.x1, second.x1) - Math.max(first.x0, second.x0);
        const overlapY = Math.min(first.baseline, second.baseline) - Math.max(first.top, second.top);
        expect(overlapX > 6 && overlapY > 6, `${edition}/${page.id}: "${first.text}" collides with "${second.text}"`).toBe(false);
      }
    }
  }, testTimeout(60_000));


  it("prints the letter's SEC text in book type on the public letter pages, with no letterhead, signature or PDF-only text", () => {
    const pages = FINANCIAL_BOOK_PAGES.filter((entry) => entry.chapterId === "shareholder-letter-2025").map((page) => render(page.id, "public"));
    expect(pages).toHaveLength(4);
    const printed = pages.join("");
    const lines = [...printed.matchAll(/<text\b[^>]*data-source-paragraph="-?\d+"[^>]*>(.*?)<\/text>/g)].map((match) => decode(match[1])).join(" ");
    expect(lines).toBe([shareholderLetter.salutation, ...SEC_LETTER_BLOCKS.map((block) => block.text)].join(" "));
    for (const svg of pages) {
      expect(svg).toContain("data-source-paragraph");
      expect(svg).not.toContain("usac-letterhead");
      expect(svg).not.toContain("letter-signature");
      expect(svg).not.toContain('font-family="Arial');
    }
    const last = printText(pages[3]);
    expect(last).toContain(shareholderLetter.source.accession);
    expect(last).toContain("forward-looking statements notice appear only in the original");
    // Only the already-public USAC brand artwork is an image in the public edition: no photographs, analyst covers or letter art.
    for (const page of FINANCIAL_BOOK_PAGES) expect(render(page.id, "public").replace(/<svg id="usac-authentic-logo"[\s\S]*?<\/svg>/, "")).not.toContain("<image");
  });

  it("prints the 2026 letter's SEC text, complete and in order, on its own four pages in both editions", () => {
    for (const edition of ["desktop", "public"] as const) {
      const pages = FINANCIAL_BOOK_PAGES.filter((entry) => entry.chapterId === "shareholder-letter-2026").map((page) => render(page.id, edition));
      expect(pages).toHaveLength(4);
      const lines = [...pages.join("").matchAll(/<text\b[^>]*data-source-paragraph="-?\d+"[^>]*>(.*?)<\/text>/g)].map((match) => decode(match[1])).join(" ");
      expect(lines).toBe([shareholderLetter2026.salutation, ...SEC_LETTER_2026_BLOCKS.map((block) => block.text)].join(" "));
      for (const svg of pages) expect(svg).not.toMatch(/usac-letterhead|letter-signature|font-family="Arial/);
      expect(printText(pages[0])).toContain("December 30, 2026 · Gary C. Evans, Chairman and CEO");
      expect(printText(pages[3]).includes(shareholderLetter2026.source.accession)).toBe(edition === "public");
    }
  });

  it("lists the letters once as a section, with a row and hit area for each year", () => {
    const svg = render("executive-index");
    expect(svg.match(/>Shareholder Letters<\/text>/g)).toHaveLength(1);
    const rows = chapterNavigation().filter((entry) => entry.indexRect);
    expect(rows.filter((entry) => entry.section).map((entry) => [entry.section!.year, chapterFolios(entry.id)])).toEqual([["2026", { first: 3, last: 6 }], ["2025", { first: 7, last: 10 }]]);
    for (const row of rows) expect(svg).toMatch(new RegExp(`id="index-${row.id}"[^>]*data-spread="${row.startSpread}"`));
    rows.slice(1).forEach((row, index) => expect(row.indexRect!.y).toBeGreaterThanOrEqual(rows[index].indexRect!.y + rows[index].indexRect!.height));
    const idaho = pagePosition("idaho-jv-agreement").folio;
    expect(printText(svg)).toContain(`Idaho JV Agreement · ${idaho}–${idaho + 1}`);
  });

  testPrintedBookContent({ printText, render, analystCovers });
});
