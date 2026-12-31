import { describe,expect,it } from "vitest";
import { openingScrollTop } from "./timelineLayout";
import { shippedTimelineGeometry } from "./timelineTestFixtures";

/** Row height and board top padding as drawn (TimelineMarkers.tsx, timeline-track.css). */
const ROW_H = 213;
const BOARD_TOP = 28;

/** Where the shipped board opens at a given screen, and whether today's row shows whole. */
function opening(boardWidth: number, viewport: number, today: string) {
  const { layout } = shippedTimelineGeometry(boardWidth, today);
  const content = BOARD_TOP + layout.rows.length * ROW_H;
  const todayTop = BOARD_TOP + layout.today.row * ROW_H;
  const top = openingScrollTop({ content, viewport, todayTop, todayHeight: ROW_H });
  const end = Math.max(0, content - viewport);
  const shows = (at: number) => todayTop >= at && todayTop + ROW_H <= at + viewport;
  return { top, end, showsToday: shows(top), endShowsToday: shows(end) };
}

describe("Timeline opening scroll", () => {
  it("keeps the latest end when today's row already shows there", () => {
    expect(openingScrollTop({ content: 1000, viewport: 600, todayTop: 600, todayHeight: 213 })).toBe(400);
    // A board shorter than the screen never scrolls.
    expect(openingScrollTop({ content: 500, viewport: 800, todayTop: 241, todayHeight: 213 })).toBe(0);
  });

  it("centres today's row when the rows ahead would push it off the top", () => {
    expect(openingScrollTop({ content: 3000, viewport: 600, todayTop: 1000, todayHeight: 200 })).toBe(800);
    // Clamped to the board: near the start it opens at the top.
    expect(openingScrollTop({ content: 3000, viewport: 600, todayTop: 100, todayHeight: 200 })).toBe(0);
  });

  it("keeps the track and TODAY label in view on a screen shorter than a row", () => {
    expect(openingScrollTop({ content: 3000, viewport: 150, todayTop: 1000, todayHeight: 213 })).toBe(1063);
  });

  it("opens with today in view on phones, where the latest end hid it", () => {
    for (const today of ["2026-09-17", "2026-11-14"]) {
      for (const [boardWidth, viewport] of [[360, 560], [390, 640], [430, 700]]) {
        const result = opening(boardWidth, viewport, today);
        expect(result.showsToday).toBe(true);
        expect(result.top).toBeLessThanOrEqual(result.end);
      }
    }
    // The bug as reported: at the latest end on a 390px phone, today was off screen.
    expect(opening(390, 640, "2026-11-14").endShowsToday).toBe(false);
  });

  it("leaves desktop where it opened before when today showed at the latest end", () => {
    for (const [boardWidth, viewport] of [[1100, 760], [1400, 900]]) {
      const result = opening(boardWidth, viewport, "2026-11-14");
      if (result.endShowsToday) expect(result.top).toBe(result.end);
      expect(result.showsToday).toBe(true);
    }
  });
});
