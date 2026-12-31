import { describe, expect, it } from "vitest";
import { NAV_ITEMS } from "../../../../../../desktop/shell/navigation/constants";
import { CALENDAR_MODES, calendarModeFromStorage, twitterAccountForCalendarMode } from "./calendarMode";

describe("unified Calendar modes", () => {
  it("exposes exactly Events and the two tracked accounts", () => {
    expect(CALENDAR_MODES).toEqual(["events", "USAC_Bull", "NYSE_UAMY"]);
  });

  it("restores only valid persisted modes", () => {
    expect(calendarModeFromStorage("NYSE_UAMY")).toBe("NYSE_UAMY");
    expect(calendarModeFromStorage("all")).toBe("events");
    expect(calendarModeFromStorage(null)).toBe("events");
  });

  it("keeps Events separate from Twitter account identity", () => {
    expect(twitterAccountForCalendarMode("events")).toBeNull();
    expect(twitterAccountForCalendarMode("USAC_Bull")).toBe("USAC_Bull");
    expect(twitterAccountForCalendarMode("NYSE_UAMY")).toBe("NYSE_UAMY");
  });

  it("keeps Calendar as the only calendar navigation destination", () => {
    expect(NAV_ITEMS.filter((item) => item.id === "calendar")).toHaveLength(1);
    expect(NAV_ITEMS.some((item) => item.id === "twitter")).toBe(false);
  });
});
