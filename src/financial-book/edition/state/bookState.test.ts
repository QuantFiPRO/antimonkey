import { describe, expect, it } from "vitest";
import { ANALYST_REPORTS } from "../../../shared/data/financial-book/company/analystCoverage";
import { analystLibraryRows, analystRowAt } from "../content/research/analystLayout";
import { BOOK_STATE_TTL_MS, readBookState, spreadForPage, writeBookState } from "./bookState";
import { FINANCIAL_BOOK_PAGES, FINANCIAL_BOOK_SPREADS, REGISTER_PAGE_COUNT } from "./config";
import { closurePose } from "../../scene/geometry/turn/turnScene";

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

describe("remembered binder place", () => {
  it("returns to the spread of the remembered page, as when leaving page 30 and coming back", () => {
    const storage = memoryStorage();
    writeBookState({ pageId: "market-reserves" }, storage);
    const state = readBookState(storage);
    const spread = spreadForPage(state.pageId);
    expect(FINANCIAL_BOOK_PAGES.findIndex((page) => page.id === "market-united-states") + 1).toBe(30);
    expect(FINANCIAL_BOOK_SPREADS[spread].rightPageId).toBe("market-united-states");
    // Patches merge: closing keeps the remembered page.
    writeBookState({ closed: true }, storage);
    expect(readBookState(storage)).toEqual({ pageId: "market-reserves", closed: true });
  });

  it("opens at the contents for an unknown page and survives unavailable or corrupt storage", () => {
    expect(spreadForPage(undefined)).toBe(0);
    expect(spreadForPage("shareholder-letter-8")).toBe(0);
    // A place in a longer, earlier register returns to the register's last spread.
    const lastRegister = FINANCIAL_BOOK_SPREADS.findIndex((spread) => spread.rightPageId === `institutions-register-${REGISTER_PAGE_COUNT}`);
    expect(spreadForPage("institutions-register-7")).toBe(lastRegister);
    expect(readBookState(null)).toEqual({});
    expect(readBookState({ getItem: () => "{not json" })).toEqual({});
    expect(() => writeBookState({ closed: true }, { getItem: () => null, setItem: () => { throw new Error("quota"); } })).not.toThrow();
  });
});

describe("remembered place expiry", () => {
  const HOUR = 60 * 60 * 1000;
  it("keeps the place for 18 hours after the last turn, then opens on the contents", () => {
    const storage = memoryStorage();
    const t0 = Date.UTC(2026, 9, 15, 12);
    writeBookState({ pageId: "market-reserves", closed: true }, storage, t0);
    expect(readBookState(storage, t0 + 17 * HOUR)).toEqual({ pageId: "market-reserves", closed: true });
    expect(BOOK_STATE_TTL_MS).toBe(18 * HOUR);
    expect(readBookState(storage, t0 + 18 * HOUR)).toEqual({});
    expect(spreadForPage(readBookState(storage, t0 + 18 * HOUR).pageId)).toBe(0);
  });
  it("restarts the clock on every turn, and forgets stale fields when a new place is saved", () => {
    const storage = memoryStorage();
    const t0 = Date.UTC(2026, 9, 15, 12);
    writeBookState({ pageId: "market-reserves", closed: true }, storage, t0);
    writeBookState({ pageId: "market-united-states" }, storage, t0 + 10 * HOUR);
    expect(readBookState(storage, t0 + 27 * HOUR)).toEqual({ pageId: "market-united-states", closed: true });
    writeBookState({ closed: true }, storage, t0 + 60 * HOUR);
    expect(readBookState(storage, t0 + 60 * HOUR)).toEqual({ closed: true });
  });
  it("treats a place saved before the expiry existed (no timestamp) as stale", () => {
    expect(readBookState({ getItem: () => JSON.stringify({ pageId: "market-reserves" }) })).toEqual({});
  });
});

describe("analyst library rows", () => {
  it("gives every report a separate row inside the page, and finds the row under a page point", () => {
    const rows = analystLibraryRows();
    expect(rows).toHaveLength(ANALYST_REPORTS.length);
    rows.forEach((row, index) => {
      expect(row.rect.y + row.rect.height).toBeLessThanOrEqual(3340 / 3584);
      if (index) expect(row.rect.y).toBeGreaterThanOrEqual(rows[index - 1].rect.y + rows[index - 1].rect.height);
      expect(analystRowAt(row.rect.x + row.rect.width / 2, row.rect.y + row.rect.height / 2)?.report.id).toBe(row.report.id);
    });
    expect(analystRowAt(.5, .2)).toBeNull();
    // More reports compress the rows; the physical page is unchanged.
    const many = Array.from({ length: 9 }, (_, index) => ({ ...ANALYST_REPORTS[0], id: `report-${index}` }));
    const compressed = analystLibraryRows(many);
    expect(compressed.at(-1)!.rect.y + compressed.at(-1)!.rect.height).toBeLessThanOrEqual(3340 / 3584);
  });
});

describe("closing the binder", () => {
  it("folds the front board over first, then slides the closed block to the centre", () => {
    expect(closurePose(0)).toEqual({ swing: 0, slide: 0 });
    expect(closurePose(1)).toEqual({ swing: 1, slide: 1 });
    expect(closurePose(.4).slide).toBe(0);
    expect(closurePose(.8).swing).toBe(1);
    expect(closurePose(.6).swing).toBeGreaterThan(closurePose(.6).slide);
  });
});
