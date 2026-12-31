import { describe, it, expect } from "vitest";
import { buildMonthGrid, buildMonths, calendarDayAction, gridRows, TIMELINE_RANGE, getEventType } from "./calendarShared";
import type { TimelineRecord } from "../../../../../support/model/types";

function rec(id: string, date: string): TimelineRecord {
  return { id, collectionId: "c", event: id, date, notes: "", type: "", image: "", created: "", updated: "" };
}

describe("manual event types and insider purchase styling", () => {
  it.each(["facebook", "twitter"])("recognizes %s without changing legacy fallbacks", type => {
    expect(getEventType({ type })).toBe(type);
    expect(getEventType({ type: "" })).toBe("news");
    expect(getEventType({ type: "unknown" })).toBe("news");
    expect(getEventType({ type: "toString" })).toBe("news");
  });
  it.each([
    "Gary Evans buys 20,000 shares", "Director B. Aguirre buys 1,400 shares",
    "Director L. Bardswich buys 20,000 shares", "Jon Marinelli Insider Buy", "Director purchased shares",
    "Insider filing", "Buy and sell transactions",
  ])("reads an older insider record as a buy: %s", event => {
    expect(getEventType({ type: "insider", event })).toBe("insider_buy");
    expect(getEventType({ type: "news", event })).toBe("news");
  });
  it.each(["Director sells shares", "Insider sale", "John Isaak sold 10,000 shares"])("reads an older insider sale as a sell: %s", event => {
    expect(getEventType({ type: "insider", event })).toBe("insider_sell");
  });
  it("keeps the explicit buy and sell types", () => {
    expect(getEventType({ type: "insider_buy", event: "Director sells" })).toBe("insider_buy");
    expect(getEventType({ type: "insider_sell" })).toBe("insider_sell");
  });
});

describe("calendar day actions", () => {
  it("opens Add Event for an empty desktop day", () => {
    expect(calendarDayAction(true, 0)).toBe("add");
  });

  it("edits the existing event when a desktop day has one event", () => {
    expect(calendarDayAction(true, 1)).toBe("edit");
  });

  it.each([2, 3])("offers a choice of saved events on a desktop day with %i events", eventCount => {
    expect(calendarDayAction(true, eventCount)).toBe("list");
  });

  it.each([1, 3])("opens the read-only list on the web with %i events", (eventCount) => {
    expect(calendarDayAction(false, eventCount)).toBe("list");
  });

  it("leaves an empty public day inactive", () => {
    expect(calendarDayAction(false, 0)).toBeNull();
  });
});

describe("buildMonthGrid", () => {
  const now = new Date(2026, 8, 9);
  it("keeps weekday columns aligned for every month and retains hidden weekend records", () => {
    const events = [rec("saturday", "2026-05-30"), rec("sunday", "2026-05-31")];
    const months = buildMonthGrid(events, event => event.date, { start: { year: 2026, month: 0 }, end: { year: 2026, month: 11 } }, new Map(), now);
    for (const month of months) {
      const shown = month.days.filter((_, i) => i % 7 !== 0 && i % 7 !== 6);
      for (const [i, day] of shown.entries()) if (day) expect(day.dayOfWeek).toBe(i % 5 + 1);
      expect(gridRows(month, true)).toBe(Math.ceil(shown.length / 5));
    }
    const may = months[4];
    expect(gridRows(may)).toBe(6);
    expect(gridRows(may, true)).toBe(5);
    expect(may.days.flatMap(day => day?.events ?? []).map(event => event.id)).toEqual(["saturday", "sunday"]);
    expect(may.eventCount).toBe(2);
  });

  it("covers exactly the requested range with leading blanks", () => {
    const months = buildMonthGrid([], () => "", { start: { year: 2026, month: 7 }, end: { year: 2026, month: 8 } }, new Map(), now);
    expect(months.map((m) => m.label)).toEqual(["August 2026", "September 2026"]);
    // 1 Aug 2026 is a Saturday: six blank cells, then 31 days.
    expect(months[0].days.slice(0, 6).every((d) => d === null)).toBe(true);
    expect(months[0].days.filter(Boolean)).toHaveLength(31);
    expect(gridRows(months[0])).toBe(6);
  });

  it("buckets by the key verbatim and keeps input order within a day", () => {
    const items = [
      { id: "a", key: "2026-09-01" },
      { id: "b", key: "2026-09-01" },
      { id: "c", key: "2026-9-2" },
      { id: "junk", key: "" },
    ];
    const months = buildMonthGrid(items, (i) => i.key, { start: { year: 2026, month: 8 }, end: { year: 2026, month: 8 } }, new Map(), now);
    const sep = months[0];
    expect(sep.eventCount).toBe(3);
    const day1 = sep.days.find((d) => d?.day === 1)!;
    expect(day1.events.map((i) => i.id)).toEqual(["a", "b"]);
    expect(sep.days.find((d) => d?.day === 2)!.events.map((i) => i.id)).toEqual(["c"]);
    expect(sep.days.find((d) => d?.day === 9)!.isToday).toBe(true);
    expect(sep.days.find((d) => d?.day === 8)!.isToday).toBe(false);
  });

  it("never parses the key as a date, so no timezone shift", () => {
    const months = buildMonthGrid(["2026-09-30"], (k) => k, { start: { year: 2026, month: 8 }, end: { year: 2026, month: 8 } }, new Map(), now);
    expect(months[0].days.find((d) => d?.day === 30)!.events).toEqual(["2026-09-30"]);
    expect(months[0].days.find((d) => d?.day === 29)!.events).toEqual([]);
  });
});

describe("buildMonths (timeline calendar)", () => {
  it("keeps its fixed window and UTC-substring bucketing", () => {
    const months = buildMonths([rec("x", "2025-09-23 23:30:00.000Z"), rec("y", "2023-08-01 12:00:00.000Z")], new Map());
    expect(months[0].label).toBe("August 2023");
    expect(months[months.length - 1].label).toBe("December 2026");
    expect(months).toHaveLength(41);
    expect(TIMELINE_RANGE.start).toEqual({ year: 2023, month: 7 });
    const sep25 = months.find((m) => m.label === "September 2025")!;
    expect(sep25.days.find((d) => d?.day === 23)!.events[0].id).toBe("x");
    expect(months[0].days.find((d) => d?.day === 1)!.events[0].id).toBe("y");
  });
});
