import { TODAY,shippedTimelineGeometry } from "./timelineTestFixtures";
import { describe,expect,it } from "vitest";
import { UAMY_TIMELINE_EVENTS } from "../../../../../data/editorial/timeline/timelineEvents";
import {
columnsForWidth,
estimateEventCardWidth,
EVENT_CARD_MAX_WIDTH,
eventCardWidthLimits,
eventAnchor,
eventDisplay,
eventDisplayYear,
layoutTimeline,
normalizeTimelineTime,
timelineGeometry as deriveTimelineGeometry,
} from "./timelineLayout";






describe("timeline data", () => {
  it("orders the combined source catalog chronologically in the layout", () => {
    const anchors = layoutTimeline(UAMY_TIMELINE_EVENTS, TODAY, 10).events.map(placed => eventAnchor(placed.event));

    expect(UAMY_TIMELINE_EVENTS).toHaveLength(66);
    // The deck's two whole-year 2026 roadmap targets were removed on request: a year-only card sat at an arbitrary mid-year spot.
    expect(UAMY_TIMELINE_EVENTS.some(event => /Hydromet Construction Roadmap|Zeolite Revenue Growth Roadmap/.test(event.title))).toBe(false);
    expect(anchors).toEqual([...anchors].sort());
    expect(UAMY_TIMELINE_EVENTS[0].title).toBe("VIP Site Visit");
    expect(UAMY_TIMELINE_EVENTS[47].title).toBe(
      "Cobalt Revenue Start",
    );
  });

  it("carries the supplied catalyst timing and certainty without invented dates", () => {
    const event = (title: string) => UAMY_TIMELINE_EVENTS.find((item) => item.title === title);

    expect(event("Q1 2026 Earnings")).toMatchObject({
      when: { kind: "day", date: "2026-05-14" },
      certainty: "confirmed",
    });
    expect(event("Q3 2026 Earnings")).toMatchObject({
      when: { kind: "range", start: "2026-11-11", end: "2026-11-18" },
      certainty: "estimated",
    });
    expect(event("Tungsten DFARS Restriction")).toMatchObject({
      when: { kind: "day", date: "2027-01-01" },
      certainty: "confirmed",
    });
    expect(event("Thompson Falls Renovation")).toMatchObject({
      when: { kind: "year", year: 2027 },
      certainty: "target",
    });
    expect(event("Q4/FY 2026 Earnings")).toMatchObject({
      when: { kind: "month", month: "2027-03" },
      certainty: "estimated",
    });
    expect(event("Idaho Hydromet Completion")).toMatchObject({
      when: { kind: "year-end", year: 2027 },
      certainty: "target",
    });
    expect(event("Alaska Revenue Start")).toMatchObject({
      when: { kind: "year", year: 2027 },
      certainty: "estimated",
    });
    expect(event("Zeolite / SCM Strategic Offtake")).toMatchObject({
      when: { kind: "year", year: 2028 },
      certainty: "estimated",
    });
    expect(event("Cobalt Revenue Start")).toMatchObject({
      when: { kind: "year-end", year: 2028 },
      certainty: "target",
    });
    expect(UAMY_TIMELINE_EVENTS.some((item) => /CRH/i.test(item.title))).toBe(false);
  });

  it("describes Nov 27, 2026 as the end of MOFCOM's Section 2 suspension, not a ban ending", () => {
    const onDay = UAMY_TIMELINE_EVENTS.filter(item => item.when.kind === "day" && item.when.date === "2026-11-27");
    expect(onDay).toHaveLength(1);
    const [deadline] = onDay;
    expect(deadline.title).toBe("MOFCOM Suspension Ends");
    expect(deadline.title).not.toMatch(/ban/i);
    expect(deadline.detail).toMatch(/No\. 72/);
    expect(deadline.detail).toMatch(/Section 2 of MOFCOM No\. 46/);
    expect(deadline.detail).toMatch(/Section 1[^.]*was not suspended/);
    expect(deadline.detail).toMatch(/export licenses/);
    expect(deadline.detail).toMatch(/Not a guaranteed new total ban/);
  });

  it("normalizes every bundled event and retains the source order for equal anchors", () => {
    expect(() => UAMY_TIMELINE_EVENTS.forEach((item) => normalizeTimelineTime(item.when))).not.toThrow();

    const septemberEvents = UAMY_TIMELINE_EVENTS.filter(
      (item) => eventAnchor(item) === "2025-09-23",
    ).map((item) => item.title);
    expect(septemberEvents).toEqual(["Gen. Keane to Board", "$245M DoD Contract"]);
  });
});

describe("timeline temporal precision", () => {
  it("normalizes intervals without exposing an invented display day", () => {
    expect(normalizeTimelineTime({ kind: "day", date: "2027-01-01" })).toEqual({
      start: "2027-01-01",
      end: "2027-01-01",
      anchor: "2027-01-01",
      display: "JAN 1",
      year: 2027,
    });
    expect(normalizeTimelineTime({ kind: "range", start: "2026-11-11", end: "2026-11-18" })).toEqual({
      start: "2026-11-11",
      end: "2026-11-18",
      anchor: "2026-11-15",
      display: "NOV 11–18",
      year: 2026,
    });
    expect(normalizeTimelineTime({ kind: "month", month: "2027-03" })).toEqual({
      start: "2027-03-01",
      end: "2027-03-31",
      anchor: "2027-03-16",
      display: "MAR 2027",
      year: 2027,
    });
    expect(normalizeTimelineTime({ kind: "year", year: 2027 })).toEqual({
      start: "2027-01-01",
      end: "2027-12-31",
      anchor: "2027-07-02",
      display: "2027",
      year: 2027,
    });
    expect(normalizeTimelineTime({ kind: "year-end", year: 2027 })).toEqual({
      start: "2027-12-01",
      end: "2027-12-31",
      anchor: "2027-12-31",
      display: "END 2027",
      year: 2027,
    });
  });

  it("formats ranges across month boundaries without hiding either month", () => {
    expect(normalizeTimelineTime({ kind: "range", start: "2026-11-30", end: "2026-12-02" }).display).toBe(
      "NOV 30–DEC 2",
    );
  });

  it("exposes normalized anchors and public display labels through event helpers", () => {
    const event = {
      when: { kind: "month" as const, month: "2027-03" },
      title: "Q4/FY 2026 Earnings",
    };
    expect(eventAnchor(event)).toBe("2027-03-16");
    expect(eventDisplay(event)).toBe("MAR 2027");
  });

  it("shows a separate year for days and ranges without exposing interval anchors", () => {
    expect(eventDisplayYear({ when: { kind: "day", date: "2027-01-01" } })).toBe(2027);
    expect(eventDisplayYear({ when: { kind: "range", start: "2026-11-11", end: "2026-11-18" } })).toBe(
      2026,
    );
    expect(eventDisplayYear({ when: { kind: "month", month: "2027-03" } })).toBeNull();
  });

  it.each([
    [{ kind: "day", date: "2026-02-29" }, "Invalid timeline date"],
    [{ kind: "day", date: "2026-2-03" }, "Invalid timeline date"],
    [{ kind: "range", start: "2026-11-18", end: "2026-11-11" }, "ends before it starts"],
    [{ kind: "month", month: "2027-13" }, "Invalid timeline month"],
    [{ kind: "month", month: "2027-3" }, "Invalid timeline month"],
    [{ kind: "year", year: 1899 }, "Invalid timeline year"],
    [{ kind: "year-end", year: 2201 }, "Invalid timeline year"],
  ] as const)("rejects malformed static time spec %o", (when, message) => {
    expect(() => normalizeTimelineTime(when)).toThrow(message);
  });
});

describe("columns per row", () => {
  it("derives the shared supported desktop geometry", () => {
    expect(deriveTimelineGeometry(1100, UAMY_TIMELINE_EVENTS.length)).toEqual({
      pad: 100,
      perRow: 10,
      spacing: 100,
    });
  });

  it("keeps the page's twelve a row when they fit, and evens out the rows when not", () => {
    expect(columnsForWidth(820, 36)).toBe(12);
    expect(columnsForWidth(1100, 36)).toBe(12);
    expect(columnsForWidth(700, 36)).toBe(9); // ten fit → four rows → nine each
    expect(columnsForWidth(420, 36)).toBe(5);
    expect(columnsForWidth(820, 1)).toBe(1);
  });

  it("never lets the spacing go negative on a board too narrow for two slots", () => {
    expect(columnsForWidth(0, 36)).toBe(1);
    expect(columnsForWidth(180, 36)).toBe(1); // 180 − 2×64 < 60
    // A phone-width board with the tighter margin the page uses there.
    const perRow = columnsForWidth(240, 36, { padding: 48, minPerRow: 2 });
    expect(perRow).toBeGreaterThanOrEqual(2);
    expect((240 - 2 * 48) / (perRow - 1)).toBeGreaterThanOrEqual(60);
  });

});

describe("event card width", () => {
  it("sizes short titles compactly and keeps named summit titles under the one-line cap", () => {
    expect(estimateEventCardWidth("CEO Buy")).toBeLessThan(
      estimateEventCardWidth("NA Critical Minerals Summit"),
    );
    expect(estimateEventCardWidth("NA Critical Minerals Summit")).toBeLessThan(EVENT_CARD_MAX_WIDTH);
    expect(estimateEventCardWidth("Northern Miner Symposium")).toBeLessThan(EVENT_CARD_MAX_WIDTH);
    expect(estimateEventCardWidth("A genuinely long catalyst title that must wrap after the cap")).toBe(
      EVENT_CARD_MAX_WIDTH,
    );
  });

  it("gives the medium 2027 cards a one-line width instead of the old 196px wrap cap", () => {
    for (const title of [
      "Idaho Hydromet Completion",
      "Thompson Falls Renovation",
      "Tungsten DFARS Restriction",
    ]) {
      const width = estimateEventCardWidth(title);
      expect(width).toBeLessThanOrEqual(EVENT_CARD_MAX_WIDTH);
      expect(width).toBe(Math.min(EVENT_CARD_MAX_WIDTH, Math.ceil(title.length * 5.85 + 20)));
    }
  });

  it("keeps the named summit titles uncapped at the supported desktop width", () => {
    const { limits } = shippedTimelineGeometry(1100);
    for (const title of ["NA Critical Minerals Summit", "Northern Miner Symposium"]) {
      expect(estimateEventCardWidth(title, limits.max)).toBe(estimateEventCardWidth(title));
    }
  });

  it("shrinks below the normal minimum to stay inside a sub-92px board", () => {
    const narrowBoardWidth = 80;
    const narrowLimits = eventCardWidthLimits(narrowBoardWidth, 0, 1, 36);
    const width = estimateEventCardWidth("A long title", narrowLimits.max);

    expect(narrowLimits).toEqual({ min: 72, max: 72, edgeInset: 4 });
    expect(width + 2 * narrowLimits.edgeInset).toBeLessThanOrEqual(narrowBoardWidth);
  });

});
