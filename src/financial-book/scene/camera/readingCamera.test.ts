import { OrthographicCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { FINANCIAL_BOOK_GEOMETRY, FINANCIAL_BOOK_PAGES, FINANCIAL_BOOK_SPREADS, type FinancialBookPageSide } from "../../edition/state/config";
import { bookCameraHalfHeight, printActionAt, readingPage } from "../../edition/state/navigation/navigation";
import { BookReadingCamera, READING_PAGE_CENTER, readingFrame, singlePageReading, type BookViewport } from "./readingCamera";
import { BookTurnState, DEFAULT_BOOK_PHYSICS } from "../../edition/state/navigation/turnState";

const sizes = [[390, 720, true], [768, 960, true], [1024, 700, true], [1280, 800, false], [1440, 900, false], [1920, 1080, false]] as const;
const settle = (camera: BookReadingCamera, viewport: BookViewport, side: FinancialBookPageSide, opening = false, turning = false) => {
  for (let i = 0; i < 300; i++) camera.advance(1 / 60, viewport, side, opening, turning);
  return camera.frame;
};

describe("responsive physical book camera", () => {
  it.each(sizes)("selects framing from the %ipx by %ipx container", (width, height, expected) => {
    expect(singlePageReading({ width, height })).toBe(expected);
    expect(readingFrame({ width, height }, null)).toEqual({ x: 0, halfHeight: bookCameraHalfHeight(width / height) });
  });

  it("fits both pages independently within the unchanged Three camera angle, without stretching", () => {
    for (const [width, height] of sizes) for (const side of ["left", "right"] as const) {
      const { x, halfHeight: half } = readingFrame({ width, height }, side);
      const camera = new OrthographicCamera(-half * width / height, half * width / height, half, -half, 8, 22);
      camera.position.set(x, 14, .9); camera.lookAt(x, .13, 0); camera.updateMatrixWorld();
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) for (const y of [.055, .30]) {
        const point = new Vector3(x + dx * FINANCIAL_BOOK_GEOMETRY.pageWidth / 2, y, dz * FINANCIAL_BOOK_GEOMETRY.pageHeight / 2).project(camera);
        expect(Math.abs(point.x)).toBeLessThan(1); expect(Math.abs(point.y)).toBeLessThan(1);
      }
    }
    const phone = { width: 390, height: 720 };
    expect(readingFrame(phone, "left").halfHeight).toBeLessThan(readingFrame(phone, null).halfHeight / 2);
  });

  it("keeps the full opening and both facing pages before smoothly approaching the left page", () => {
    const viewport = { width: 390, height: 720 }, camera = new BookReadingCamera(viewport);
    const full = readingFrame(viewport, null);
    expect(settle(camera, viewport, "left", true)).toEqual(full);
    for (let i = 0; i < 4; i++) expect(camera.advance(.05, viewport, "left", false, false)).toEqual(full);
    const first = camera.advance(.05, viewport, "left", false, false);
    expect(first.x).toBeLessThan(0); expect(first.x).toBeGreaterThan(-READING_PAGE_CENTER);
    expect(first.halfHeight).toBeGreaterThan(readingFrame(viewport, "left").halfHeight);
    expect(settle(camera, viewport, "left")).toEqual(readingFrame(viewport, "left"));
    expect(camera.animating).toBe(false);
  });

  it("eases between sides, shows the physical turn, then settles on its requested destination", () => {
    const viewport = { width: 768, height: 960 }, camera = new BookReadingCamera(viewport);
    settle(camera, viewport, "left");
    const first = camera.advance(1 / 60, viewport, "right", false, false);
    expect(first.x).toBeGreaterThan(-READING_PAGE_CENTER); expect(first.x).toBeLessThan(READING_PAGE_CENTER);
    expect(settle(camera, viewport, "right").x).toBe(READING_PAGE_CENTER);
    expect(settle(camera, viewport, "left", false, true)).toEqual(readingFrame(viewport, null));
    expect(settle(camera, viewport, "left")).toEqual(readingFrame(viewport, "left"));
  });

  it("resizes and returns to the desktop frame without changing a saved right-page position or in-flight packet", () => {
    const viewport = { width: 390, height: 720 }, camera = new BookReadingCamera(viewport);
    const state = new BookTurnState({ ...DEFAULT_BOOK_PHYSICS, spreadCount: FINANCIAL_BOOK_SPREADS.length }, 4);
    const page = 9;
    settle(camera, viewport, "right");
    for (const [width, height] of sizes) {
      const size = { width, height }, before = { ...camera.frame };
      camera.advance(0, size, "right", false, false);
      expect(camera.frame).toEqual(before);
      expect(settle(camera, size, "right")).toEqual(readingFrame(size, singlePageReading(size) ? "right" : null));
      expect(state.frame().settledSpread).toBe(Math.floor(page / 2));
    }
    state.request(5); state.advance(.3);
    const packet = structuredClone(state.frame());
    settle(camera, viewport, "left", false, true);
    expect(state.frame()).toEqual(packet);
  });
});

describe("single physical page sequence", () => {
  it("visits every printed page in order in both directions using the existing turn state", () => {
    const state = new BookTurnState({ ...DEFAULT_BOOK_PHYSICS, spreadCount: FINANCIAL_BOOK_SPREADS.length });
    let page = 0;
    const visited = [FINANCIAL_BOOK_PAGES[0].id];
    const next = (key: string) => {
      const destination = readingPage(key, page)!;
      const previousSpread = Math.floor(page / 2), spread = Math.floor(destination / 2);
      state.request(spread);
      expect(!!state.frame().active).toBe(spread !== previousSpread);
      state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds + .001);
      expect(state.frame().settledSpread).toBe(spread);
      expect(state.frame().active).toBeNull();
      page = destination;
    };
    for (let i = 1; i < FINANCIAL_BOOK_PAGES.length; i++) { next("ArrowRight"); visited.push(FINANCIAL_BOOK_PAGES[page].id); }
    expect(visited).toEqual(FINANCIAL_BOOK_PAGES.map(entry => entry.id));
    expect(readingPage("ArrowRight", page)).toBe(page);
    for (let i = page; i > 0; i--) { next("ArrowLeft"); expect(page).toBe(i - 1); }
    expect(readingPage("PageUp", 0)).toBe(0);
    expect(readingPage("End", 0)).toBe(FINANCIAL_BOOK_PAGES.length - 1);
    expect(readingPage("Home", page)).toBe(0);
    expect(readingPage("Tab", page)).toBeNull();
  });

  it("reuses printed corner actions for each page without skipping its facing page", () => {
    for (const [index, page] of FINANCIAL_BOOK_PAGES.entries()) {
      const previous = printActionAt(page.id, .1, .96, true), next = printActionAt(page.id, .9, .96, true);
      expect(previous?.page ?? null).toBe(index > 0 ? index - 1 : null);
      expect(next?.page ?? null).toBe(index < FINANCIAL_BOOK_PAGES.length - 1 ? index + 1 : null);
      expect(printActionAt(page.id, .5, .5, true)).toBeNull();
    }
  });
});
