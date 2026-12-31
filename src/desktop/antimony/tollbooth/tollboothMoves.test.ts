import { describe, expect, test } from "vitest";
import type { TimelineRecord } from "../../../shared/support/model/types";
import { classifyEvent } from "./tollboothLanes";
import { buildReactions, eventSessionDate } from "./tollboothMoves";

type TimelineRow = Pick<TimelineRecord, "id" | "date" | "type" | "event" | "notes">;

const row = (event: string, notes = "", type = ""): Pick<TimelineRecord, "event" | "notes" | "type"> => ({ event, notes, type })

describe("classifyEvent", () => {
  test.each([
    ["$245M DLA Contract Awarded", "contracts"],
    ["$15,437,345 Delivery order DoW", "contracts"],
    ["~82,000 pounds of ingots delivered to the DLA ", "contracts"],
    ["Restart of Mining Operations on Stibnite Hill", "operations"],
    ["UAMY x USAS Idaho hydromet JV announced 51/49 split, UAMY managing member", "operations"],
    ["Increases Alaska stake to 24,000 Acres", "operations"],
    ["China Mofcom No 72", "policy"],
    ["Trump & Xi agree to 1 year Truce", "policy"],
    ["E.U. to propose a critical minerals partnership with the U.S.", "policy"],
    ["Zimbabwe confirms a halt on antimony and tungsten exports", "policy"],
    ["Guidance cut $125M → $60", "earnings"],
    ["Q2 2026 Earnings ", "earnings"],
    ["AGP Raises PT", "analysts"],
    ["Texas Capital Securities initiates coverage - Buy Rating", "analysts"],
    ["W Blair, AGP, B. Riley Reiterate", "analysts"],
    ["T. Rowe +9,947,422", "institutions"],
    ["State of Alaska 13F buys 60,000 shares", "institutions"],
    ["Citigroup raises stake 745.6% to 107,749 shares", "institutions"],
    ["Director L. Bardswich buys 20,000 shares", "insiders"],
    ["Form 144 CFO sold 100,000 shares @ $9.75", "insiders"],
    ["UAMY insider cluster buys", "insiders"],
    ["$400m Shelf, dilution 15m shares", "corporate"],
    ["Institutional $18m", "corporate"],
    ["ATM: 4,199,997 shares", "corporate"],
    ["Winkler named permanent CFO", "corporate"],
    ["Pre-14A Filed, Vote June 12th", "corporate"],
    ["RMX acquires Thompson Falls Antimony Project", "peers"],
    ["Teck targets 2× antimony capacity at Trail", "peers"],
    ["Mines & Money Conference", "media"],
    ["Inside the ICE House Podcast ", "media"],
    ["CEO on Fox Business", "media"],
  ] satisfies Array<[string, ReturnType<typeof classifyEvent>]>)("%s -> %s", (event, lane) => {
    expect(classifyEvent(row(event))).toBe(lane)
  })

  test("tape observations are excluded, including ones in the notes", () => {
    expect(classifyEvent(row("Stock hits ATH"))).toBe("tape")
    expect(classifyEvent(row("New ATH Borrow Rate - 15.94%"))).toBe("tape")
    expect(classifyEvent(row("Worst day since 2020."))).toBe("tape")
    expect(classifyEvent(row("$4.2M January 2027 Leaps Whale"))).toBe("tape")
    expect(classifyEvent(row("Stock bounces off 200SMA"))).toBe("tape")
    expect(classifyEvent(row("", "IV% Cut 50%", "news"))).toBe("tape")
    expect(classifyEvent(row("Tungsten spot $2,650", "", "tung"))).toBe("tape")
  })

  test("the event title wins over the notes, then notes, then the row type", () => {
    expect(classifyEvent(row("Gary Evans attends Trump mining roundtable", "State Street +3.29M; BlackRock +1.46M"))).toBe("policy")
    expect(classifyEvent(row("H.C. Wainwright DD", "$2.5 PT Buy"))).toBe("analysts")
    expect(classifyEvent(row("Piper Sandler Growth Frontiers.", "", "conference"))).toBe("media")
    expect(classifyEvent(row("", "", "image"))).toBeNull()
  })
})

describe("eventSessionDate", () => {
  test("a stamp at or after 16:00 ET belongs to the next session", () => {
    expect(eventSessionDate("2026-08-11 20:07:39.000Z")).toBe("2026-08-12")
    expect(eventSessionDate("2026-05-15 01:15:42.000Z")).toBe("2026-05-15")
  })

  test("date-only rows stamped at noon UTC stay on their own day", () => {
    expect(eventSessionDate("2025-09-23 12:00:00.000Z")).toBe("2025-09-23")
  })

  test("empty and invalid stamps are skipped", () => {
    expect(eventSessionDate("")).toBeNull()
    expect(eventSessionDate("not a date")).toBeNull()
  })
})

describe("buildReactions", () => {
  const closes = [
    { date: "2026-09-28", close: 10 },
    { date: "2026-09-29", close: 10 },
    { date: "2026-09-30", close: 11 },
    { date: "2026-10-01", close: 9.9 },
    { date: "2026-10-02", close: 9.9 },
    { date: "2026-10-05", close: 10.89 },
  ]
  const timeline: TimelineRow[] = [
    { id: "a", date: "2026-09-30 12:00:00.000Z", type: "news", event: "DLA delivery schedule: ~396K lbs / ~$12.3M", notes: "" },
    { id: "b", date: "2026-09-30 12:00:00.000Z", type: "news", event: "$29,978,736 Delivery order DoW", notes: "" },
    { id: "c", date: "2026-10-01 12:00:00.000Z", type: "pt", event: "AGP Reiterates Buy", notes: "" },
    { id: "d", date: "2026-10-03 12:00:00.000Z", type: "news", event: "Approved DLA Supplier", notes: "" },
    { id: "e", date: "2026-10-02 12:00:00.000Z", type: "news", event: "Stock hits ATH", notes: "" },
    { id: "f", date: "2026-10-09 12:00:00.000Z", type: "news", event: "Approved DLA Supplier", notes: "" },
  ]
  const model = buildReactions(timeline, closes)

  test("same lane and session collapse into one stick with every event kept", () => {
    const sept30 = model.sticks.filter((s) => s.session === "2026-09-30")
    expect(sept30).toHaveLength(1)
    expect(sept30[0].events.map((e) => e.id)).toEqual(["a", "b"])
    expect(sept30[0].ret).toBeCloseTo(0.1, 10)
  })

  test("weekend events resolve to the next session and future ones drop", () => {
    const contracts = model.sticks.filter((s) => s.lane === "contracts").map((s) => s.session)
    expect(contracts).toEqual(["2026-09-30", "2026-10-05"])
  })

  test("lane summaries measure against the typical absolute session move", () => {
    const contracts = model.lanes.find((l) => l.key === "contracts")!
    expect(contracts.sessions).toBe(2)
    expect(contracts.events).toBe(3)
    expect(contracts.avgRet).toBeCloseTo(0.1, 10)
    expect(contracts.upShare).toBe(1)
    expect(model.baselineAbs).toBeCloseTo((0.1 + 0.1 + 0 + 0.1) / 4, 10)
    expect(contracts.intensity).toBeCloseTo(0.1 / model.baselineAbs, 10)
    expect(model.excluded).toBe(1)
  })
})
