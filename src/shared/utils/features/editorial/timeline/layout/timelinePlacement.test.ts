import { describe,expect,it } from "vitest";
import { UAMY_TIMELINE_EVENTS,UAMY_OWNER_TIMELINE_EVENTS } from "../../../../../data/editorial/timeline/timelineEvents";
import { chooseTodayLabelOffset,columnsForWidth,daysBetween,layoutTimeline,localDayKey,placeEventCardOffsets } from "./timelineLayout";
import { BOARD_WIDTHS,shippedTimelineGeometry,TODAY } from "./timelineTestFixtures";

describe("event card row placement", () => {
  it("keeps shipped cards in bounds and separated at every repeated level across the width sweep", () => {
    for (const boardWidth of BOARD_WIDTHS) {
      const { cards, layout, limits, pad, perRow, spacing } = shippedTimelineGeometry(boardWidth);
      const offsets = placeEventCardOffsets(cards, boardWidth, limits.edgeInset);
      const groups = new Map<string, Array<(typeof cards)[number] & { center: number }>>();

      if (perRow > 1) {
        expect(limits.max, `${boardWidth}px edge-anchor cap`).toBeLessThanOrEqual(
          2 * (pad - limits.edgeInset),
        );
      }

      cards.forEach((card, index) => {
        const center = card.anchorX + offsets[index];
        expect(center - card.width / 2, `${boardWidth}px left edge`).toBeGreaterThanOrEqual(
          limits.edgeInset - 1e-7,
        );
        expect(center + card.width / 2, `${boardWidth}px right edge`).toBeLessThanOrEqual(
          boardWidth - limits.edgeInset + 1e-7,
        );

        const adjacentHigherStem = layout.events.some(
          (event) =>
            event.row === card.row &&
            Math.abs(event.column - card.column) === 1 &&
            event.level > card.level,
        );
        if (adjacentHigherStem) {
          expect(
            Math.abs(offsets[index]) + card.width / 2,
            `${boardWidth}px row ${card.row} column ${card.column}`,
          ).toBeLessThanOrEqual(spacing - 5 + 1e-7);
        }

        const key = `${card.row}:${card.level}`;
        const group = groups.get(key) ?? [];
        group.push({ ...card, center });
        groups.set(key, group);
      });

      for (const group of groups.values()) {
        group.sort((a, b) => a.anchorX - b.anchorX);
        for (let index = 1; index < group.length; index++) {
          const previous = group[index - 1];
          const current = group[index];
          const gap = current.center - current.width / 2 - (previous.center + previous.width / 2);
          expect(gap, `${boardWidth}px row ${current.row} level ${current.level}`).toBeGreaterThanOrEqual(
            8 - 1e-7,
          );
        }
      }
    }
  });
});

describe("serpentine layout", () => {
  // This fixture verifies the original geometry and Sep 17 interpolation. The
  // expanded source set has its own ordering and date-precision checks above.
  const perRow = columnsForWidth(1100, UAMY_OWNER_TIMELINE_EVENTS.length);
  const layout = layoutTimeline(UAMY_OWNER_TIMELINE_EVENTS, TODAY, perRow);

  it("snakes: even rows read left to right, odd rows right to left", () => {
    expect(layout.events).toHaveLength(UAMY_OWNER_TIMELINE_EVENTS.length);
    expect(layout.events.map((placed) => placed.event.title)).toContain(
      "Idaho Hydromet Completion",
    );
    for (const row of layout.rows) expect(row.reversed).toBe(row.index % 2 === 1);
    for (const placed of layout.events) {
      expect(placed.row).toBe(Math.floor(placed.index / perRow));
      expect(placed.step).toBe(placed.index % perRow);
      expect(placed.column).toBe(
        layout.rows[placed.row].reversed ? perRow - 1 - placed.step : placed.step,
      );
    }
  });

  it("staggers neighbouring cards onto different heights", () => {
    for (const row of layout.rows) {
      const cards = layout.events.filter((e) => e.row === row.index).sort((a, b) => a.column - b.column);
      for (let i = 1; i < cards.length; i++) expect(cards[i].level).not.toBe(cards[i - 1].level);
    }
  });

  it("dims what is behind today and points at the next event", () => {
    const state = (title: string) => layout.events.find((placed) => placed.event.title === title)?.state;
    expect(state("Q2 2026 Earnings")).toBe("past");
    expect(state("Trump–Xi Summit")).toBe("upcoming");
    expect(state("Q3 2026 Earnings")).toBe("upcoming");
    expect(state("Idaho Hydromet Completion")).toBe("upcoming");
    expect(layout.events.filter((e) => e.next).map((e) => e.event.title)).toEqual(["Trump–Xi Summit"]);
  });

  it("puts today between the events around it, by date", () => {
    expect(layout.today.row).toBe(2);
    expect(layout.today.column).toBeCloseTo(
      8 + daysBetween("2026-08-11", TODAY) / daysBetween("2026-08-11", "2026-09-24"),
      9,
    );
  });

  it("marks where the year turns over", () => {
    expect(layout.years.map((mark) => mark.year)).toEqual([2026, 2027, 2028]);
  });

  it("puts the short row at the start so the latest row fills back toward 2027", () => {
    const shifted = layoutTimeline(UAMY_TIMELINE_EVENTS, TODAY, 10);
    expect(shifted.rows[0].count).toBe(6);
    expect(shifted.rows.at(-1)).toMatchObject({ count: 10, reversed: true });
    const latest = shifted.events.at(-1)!;
    expect(latest.event.title).toBe("Cobalt Revenue Start");
    expect(latest.row).toBe(shifted.rows.length - 1);
    expect(latest.column).toBe(0);
    expect(shifted.events.filter((event) => event.row === latest.row)).toHaveLength(10);
  });
});

describe("today on the track", () => {
  const events = [
    { when: { kind: "day" as const, date: "2026-01-01" }, title: "A" },
    { when: { kind: "day" as const, date: "2026-01-10" }, title: "B" },
    { when: { kind: "day" as const, date: "2026-01-20" }, title: "C" },
    { when: { kind: "day" as const, date: "2026-01-30" }, title: "D" },
  ];

  it("lands on an event that falls today and makes it the live one", () => {
    const layout = layoutTimeline(events, "2026-01-10", 4);
    expect(layout.today).toEqual({ row: 0, column: 2 });
    expect(layout.events[1].state).toBe("today");
    expect(layout.events[1].next).toBe(true);
    expect(layout.events[0].state).toBe("past");
  });

  it("sits before the first event and after the last", () => {
    expect(layoutTimeline(events, "2025-12-01", 4).today).toEqual({ row: 0, column: 3.5 });
    expect(layoutTimeline(events, "2026-03-01", 4).today).toEqual({ row: 0, column: -0.5 });
    // Ending on a reversed row, "after the last" is to its left.
    expect(layoutTimeline(events, "2026-03-01", 2).today).toEqual({ row: 1, column: -0.5 });
  });

  it("takes the nearer side of a turn in the track", () => {
    // Two per row: B ends row 0 (slot 1), C starts reversed row 1 (slot 1).
    expect(layoutTimeline(events, "2026-01-12", 2).today).toEqual({ row: 0, column: 1.5 });
    expect(layoutTimeline(events, "2026-01-18", 2).today).toEqual({ row: 1, column: 1.5 });
  });

  it("keeps same-day events in the source's order", () => {
    const same = [
      { when: { kind: "day" as const, date: "2025-09-23" }, title: "Gen. Keane to Board" },
      { when: { kind: "day" as const, date: "2025-09-23" }, title: "$245M DoD Contract" },
      { when: { kind: "day" as const, date: "2025-09-16" }, title: "Q3 Investor Summit" },
    ];
    expect(layoutTimeline(same, TODAY, 12).events.map((e) => e.event.title)).toEqual([
      "Q3 Investor Summit",
      "Gen. Keane to Board",
      "$245M DoD Contract",
    ]);
  });

  it("preserves source order when different precisions share an anchor", () => {
    const sameAnchor = [
      { when: { kind: "month" as const, month: "2026-01" }, title: "January target" },
      { when: { kind: "day" as const, date: "2026-01-16" }, title: "Exact January midpoint" },
    ];
    expect(layoutTimeline(sameAnchor, TODAY, 12).events.map((e) => e.event.title)).toEqual([
      "January target",
      "Exact January midpoint",
    ]);
  });

  it("uses intervals for state and next-event selection", () => {
    const intervals = [
      { when: { kind: "range" as const, start: "2026-01-10", end: "2026-01-20" }, title: "Range" },
      { when: { kind: "day" as const, date: "2026-02-01" }, title: "Later" },
    ];
    const layout = layoutTimeline(intervals, "2026-01-18", 4);
    expect(layout.events.map(({ state, next }) => ({ state, next }))).toEqual([
      { state: "today", next: true },
      { state: "upcoming", next: false },
    ]);
  });
});

describe("calendar days", () => {
  it("counts days without a time zone moving them", () => {
    expect(daysBetween("2025-12-30", "2026-01-05")).toBe(6);
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2); // across US DST
    expect(daysBetween("2026-11-12", "2026-08-11")).toBe(-93);
  });

  it("reads the local calendar day", () => {
    expect(localDayKey(new Date(2026, 8, 17, 23, 59))).toBe("2026-09-17");
    expect(localDayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("TODAY label collision", () => {
  it.each([820, 1100, 1440])(
    "uses a small deterministic shift only for the shipped Sep 20/Sep 24 proximity at %ipx",
    (boardWidth) => {
      const { layout, xOf } = shippedTimelineGeometry(boardWidth, "2026-09-20", UAMY_OWNER_TIMELINE_EVENTS);
      const todayX = xOf(layout.today.column);
      const anchors = layout.events.filter((event) => event.row === layout.today.row).map((event) => xOf(event.column));
      const clearAnchors = anchors.filter((anchor) => Math.abs(anchor - todayX) >= 18);
      const nearAnchor = xOf(
        layout.events.find((event) => event.event.title === "Trump–Xi Summit")?.column ?? Number.NaN,
      );

      const edgeOffset = Math.max(104 / 2 - todayX, Math.min(0, boardWidth - 104 / 2 - todayX));
      expect(chooseTodayLabelOffset(todayX, 104, boardWidth, clearAnchors)).toBe(edgeOffset);

      const offset = chooseTodayLabelOffset(todayX, 104, boardWidth, anchors);
      expect(offset).not.toBe(0);
      expect(chooseTodayLabelOffset(todayX, 104, boardWidth, anchors)).toBe(offset);
      expect(Math.abs(offset)).toBeLessThanOrEqual(16);
      expect(Math.abs(todayX + offset - nearAnchor)).toBeGreaterThanOrEqual(18);
    },
  );

  it("returns bounded zero when no nearby candidate clears", () => {
    const anchors = Array.from({ length: 13 }, (_, index) => 152 + index * 8);
    expect(chooseTodayLabelOffset(200, 104, 400, anchors)).toBe(0);
  });
});
