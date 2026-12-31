import { afterEach, describe, expect, it, vi } from "vitest";
import { readCalendarLoad, writeCalendarLoad } from "./calendarLoadCache";
import type { TimelineRecord } from "../../../support/model/types";

const event = { id: "e1", event: "Plant visit" } as TimelineRecord;
function stubStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) });
}
afterEach(() => vi.unstubAllGlobals());

describe("calendar last-load cache", () => {
  it("returns the last good load and never lets an empty answer replace it", () => {
    stubStorage();
    expect(readCalendarLoad()).toBeNull();
    writeCalendarLoad({ events: [event], prices: [{ date: "2026-11-17", close: 3, pctChange: 1 }] });
    writeCalendarLoad({ events: [], prices: [] });
    expect(readCalendarLoad()).toEqual({ events: [event], prices: [{ date: "2026-11-17", close: 3, pctChange: 1 }] });
  });

  it("treats blocked or broken storage as no cache", () => {
    vi.stubGlobal("localStorage", { getItem: () => "{not json", setItem: () => { throw new Error("full"); } });
    expect(readCalendarLoad()).toBeNull();
    expect(() => writeCalendarLoad({ events: [event], prices: [] })).not.toThrow();
  });
});
