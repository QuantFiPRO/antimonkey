import { describe, expect, it } from "vitest";
import { financialBookSnapshot } from "../../../../shared/data/financial-book";
import { BOOK_ACTION_RECTS, chapterNavigation, COVER_CLOSE_CONTROL, FINANCIAL_BOOK_PAGES, FINANCIAL_BOOK_SPREADS, PAGE_TEXTURE_SIZE, pageActions, pagePosition, pageTurnLabel } from "../config";
import { labelWidth, pageFooter } from "../../../print/svg";
import { escapeXml } from "../../../print/typeset";
import { TYPE } from "../../../print/theme";
import { renderPageSvg } from "../../../presentation/svg/renderPageSvg";
import { bookCameraHalfHeight, keyboardSpread, printActionAt } from "./navigation";
import { BookTurnState, DEFAULT_BOOK_PHYSICS } from "./turnState";
import { requiredBookPageIds } from "../../../scene/geometry/turn/turnScene";

describe("binder navigation", () => {
  it("maps only source and non-adjacent destination pages into one direct chapter turn", () => {
    const destination = chapterNavigation().find(chapter => chapter.id === "income-statement")!.startSpread!;
    const state = new BookTurnState({ ...DEFAULT_BOOK_PHYSICS, spreadCount: FINANCIAL_BOOK_SPREADS.length });
    state.request(destination);
    expect(state.frame().detachedSheets).toBe(destination);
    expect(requiredBookPageIds(state.frame())).toEqual([
      FINANCIAL_BOOK_SPREADS[0].leftPageId, FINANCIAL_BOOK_SPREADS[destination].rightPageId,
      FINANCIAL_BOOK_SPREADS[0].rightPageId, FINANCIAL_BOOK_SPREADS[destination].leftPageId,
    ]);
    state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds + 1e-6);
    expect(state.frame().settledSpread).toBe(destination);
    expect(state.frame().active).toBeNull();
  });

  it("turns from the printed outer corners only: right page forward, left page back", () => {
    const corner = (rect: typeof BOOK_ACTION_RECTS.next) => [rect.x + rect.width * .7, rect.y + rect.height * .6] as const;
    for (const [index, page] of FINANCIAL_BOOK_PAGES.entries()) {
      const spread = Math.floor(index / 2);
      const next = printActionAt(page.id, ...corner(BOOK_ACTION_RECTS.next));
      const previous = printActionAt(page.id, ...corner(BOOK_ACTION_RECTS.previous));
      if (index % 2) {
        expect(previous?.action).not.toBe("previous");
        expect(next?.destination ?? null).toBe(spread < FINANCIAL_BOOK_SPREADS.length - 1 ? spread + 1 : null);
        if (next) expect(next.corner).toEqual({ x: 1, y: 1 });
      } else {
        expect(next?.action).not.toBe("next");
        expect(previous?.destination ?? null).toBe(spread > 0 ? spread - 1 : null);
        if (previous) expect(previous.corner).toEqual({ x: 0, y: 1 });
      }
      // The body of the page never turns it, and no page prints a sources control.
      expect(printActionAt(page.id, .5, .5)).toBeNull();
      expect(printActionAt(page.id, page.id === "executive-index" ? .2 : .95, .5)).toBeNull();
      expect(printActionAt(page.id, .5, .95)).toBeNull();
      expect(printActionAt(page.id, .04, .04)).toBeNull();
    }
    expect(Object.keys(BOOK_ACTION_RECTS)).toEqual(["next", "previous"]);
  });

  it("names destination content in every printed turn control, with the full label clickable", () => {
    expect(pageTurnLabel("income-statement", "next")).toBe("Quarterly Results");
    expect(pageTurnLabel("income-quarterly-chart", "previous")).toBe("Income Statement");
    expect(pageTurnLabel("company-overview", "next")).toBe("I · 2026 LETTER");
    // Each letter's last page names the next year's divider.
    expect(pageTurnLabel("shareholder-letter-2026-4", "next")).toBe("I · 2025 LETTER");
    expect(pageTurnLabel("shareholder-letter-1", "previous")).toBe("I · 2026 LETTER");
    expect(pageTurnLabel("idaho-jv-terms", "next")).toBe("II · INCOME");
    // The letters lead into the Idaho agreement, front matter named by its page rather than "Contents".
    expect(pageTurnLabel("shareholder-letter-4", "next")).toBe("Idaho Hydromet JV");
    expect(pageTurnLabel("shareholder-letter-2026-1", "previous")).toBe("Contents");
    expect(pageTurnLabel("shareholder-letter-3", "previous")).toBe("Pages 7–8");
    expect(pageTurnLabel("income-editorial", "previous")).toBe("Idaho Hydromet JV");
    expect(pageTurnLabel("income-quarterly-record", "next")).toBe("III · CASH FLOW");
    for (const page of FINANCIAL_BOOK_PAGES) {
      const footer = pageFooter(page.id, page.tone);
      expect(footer).not.toMatch(/>(NEXT|PREVIOUS)</);
      for (const { action, rect } of pageActions(page.id)) {
        const value = pageTurnLabel(page.id, action);
        expect(value).not.toBe("");
        expect(footer).toContain(`>${escapeXml(value.toUpperCase())}</text>`);
        const control = footer.match(new RegExp(`<g id="turn-${action}"[^>]*>(.*?)</g>`))![1];
        expect(control.match(/<text\b/g)).toHaveLength(1);
        expect(control).not.toContain("<tspan");
        // Outer margin + arrow + gap + text all stay within the printed hit area.
        expect(200 + 84 + 24 + labelWidth(value, TYPE.navigation, 5)).toBeLessThanOrEqual(rect.width * PAGE_TEXTURE_SIZE.width);
      }
    }
  });

  it("keeps the hardcover control outside every printed page and within the cover rim", () => {
    expect(COVER_CLOSE_CONTROL.x + COVER_CLOSE_CONTROL.size / 2).toBeLessThan(-2.666);
    expect(COVER_CLOSE_CONTROL.x - COVER_CLOSE_CONTROL.size / 2).toBeGreaterThan(-2.84);
    for (const pageId of ["executive-index", "income-editorial", "company-overview"] as const) {
      const svg = renderPageSvg({ pageId, snapshot: financialBookSnapshot });
      expect(svg).not.toContain('id="close-book"');
      expect(svg).not.toContain('data-action="close"');
    }
  });

  it("knows chapters: page progress, the chapter beyond each boundary and stable starts", () => {
    for (const chapterId of ["shareholder-letter-2026", "shareholder-letter-2025"]) {
      const letter = FINANCIAL_BOOK_PAGES.filter(page => page.chapterId === chapterId);
      expect(letter.map(page => pagePosition(page.id).pageInChapter)).toEqual([1, 2, 3, 4]);
    }
    expect(pagePosition("shareholder-letter-2026-4").nextChapter?.id).toBe("shareholder-letter-2025");
    expect(pagePosition("shareholder-letter-4").nextChapter?.id).toBe("opening");
    expect(pagePosition("idaho-jv-terms").nextChapter?.id).toBe("income-statement");
    expect(pagePosition("market-trade").nextChapter?.id).toBe("institutions");
    expect(pagePosition(FINANCIAL_BOOK_PAGES[FINANCIAL_BOOK_PAGES.findIndex((page) => page.id === "analyst-library") - 1].id).nextChapter?.id).toBe("analyst-coverage");
    expect(chapterNavigation().map(chapter => chapter.id)).toEqual(["opening", "shareholder-letter-2026", "shareholder-letter-2025", "income-statement", "cash-flow", "historical-financials", "antimony-market", "institutions", "analyst-coverage"]);
    expect(chapterNavigation().map(chapter => chapter.roman)).toEqual(["", "I", "I", "II", "III", "IV", "V", "VI", "VII"]);
    // Dilution and Share Bridge face each other; so do the price and trade pages.
    for (const [left, right] of [["cash-flow-dilution", "cash-flow-share-bridge"], ["market-prices", "market-trade"], ["institutions-editorial", "institutions-overview"]] as const) {
      expect(pagePosition(left).side).toBe("left");
      expect(pagePosition(right).spread).toBe(pagePosition(left).spread);
    }
    expect(pagePosition("income-editorial").previousChapter?.id).toBe("opening");
    expect(pagePosition("shareholder-letter-2026-1").folio).toBe(3);
    expect(pagePosition("shareholder-letter-1").folio).toBe(7);
    for (const chapter of chapterNavigation()) expect(pagePosition(FINANCIAL_BOOK_SPREADS[chapter.startSpread!].leftPageId).pageInChapter).toBe(1);
  });

  it("clamps keyboard navigation to actual spreads while preserving normal text keys", () => {
    const last = FINANCIAL_BOOK_SPREADS.length - 1;
    expect(keyboardSpread("End", 0)).toBe(last);
    expect(keyboardSpread("Home", last)).toBe(0);
    expect(keyboardSpread("ArrowRight", last)).toBe(last);
    expect(keyboardSpread("PageUp", 0)).toBe(0);
    expect(keyboardSpread("Tab", 2)).toBeNull();
  });

  it("keeps camera pose/projection scale invariant throughout ordinary turns and resizes proportionally", () => {
    for (const [width, height] of [[960, 620], [1280, 800], [1560, 900]]) {
      const aspect = width / height;
      const resting = bookCameraHalfHeight(aspect);
      expect(resting).toBeLessThanOrEqual(2.18);
      for (const phase of [0, .04, .1, .3, .5, .8, 1]) expect(bookCameraHalfHeight(aspect, phase)).toBe(resting);
      expect(resting * aspect).toBeGreaterThanOrEqual(2.98);
    }
  });
});
