import { describe, expect, it } from "vitest";
import { FOUNDRY_LEDGER, FOUNDRY_SOURCES, SEPTEMBER_SCHEDULE_TOTAL } from "../../../shared/data/foundryLedger";
import { crossedEvents, dateBounds, dateLabel, dayTime, deliveryLedger, effectiveTime, formatDay, kilograms, orderEvents, pendingEvents, reconstruct } from "./model";
import type { EventEffect, HistoricalEvent } from "../types";

const stateAt = (date: string) => reconstruct(dayTime(date), FOUNDRY_LEDGER);
const ledgerAt = (date: string) => deliveryLedger(stateAt(date));
const synthetic = (id: string, effects: EventEffect[], evidence: HistoricalEvent["evidence"] = "filing", date = "2026-01-02"): HistoricalEvent => ({
  id, when: { kind: "day", date }, sourceId: "annual", evidence, milestone: true, title: id, detail: id, effects,
});
const delivery = (batch: string, shipments: string[], status: Extract<EventEffect, { kind: "delivery" }>["status"], amount: number | null = 100): EventEffect =>
  ({ kind: "delivery", batch, shipments, status, reported: status, mass: { value: 10, unit: "lb", basis: "finished-product" }, value: amount === null ? null : { amount, currency: "USD", approximate: false } });

describe("immutable sourced history", () => {
  it("carries primary provenance and retains the published date separately", () => {
    expect(new Set(FOUNDRY_LEDGER.map(event => event.id)).size).toBe(FOUNDRY_LEDGER.length);
    for (const event of FOUNDRY_LEDGER) {
      const source = FOUNDRY_SOURCES[event.sourceId as keyof typeof FOUNDRY_SOURCES];
      expect(source, event.id).toBeDefined();
      // Primary sources only: SEC filings, the company, its newswire, and the JV partner's own release wire.
      // V16 adds China's Ministry of Commerce, the official source of the 2024 export-control announcements.
      if (event.sourceId === "theLine") expect(source.url).toBe("https://www.youtube.com/watch?v=49izMwF3fes");
      else expect(source.url).toMatch(/^https:\/\/(www\.sec\.gov|usantimony\.com|www\.accessnewswire\.com|www\.newsfilecorp\.com|news\.mt\.gov|www\.mofcom\.gov\.cn)\//);
      expect(source.locator.length).toBeGreaterThan(10);
      expect(Number.isFinite(dayTime(source.published))).toBe(true);
      expect(Object.isFrozen(event.effects)).toBe(true);
    }
    expect(Object.isFrozen(FOUNDRY_LEDGER)).toBe(true);
    expect(Object.isFrozen(FOUNDRY_SOURCES)).toBe(true);
  });
  it("orders same-day events deterministically without mutating inputs", () => {
    const a = synthetic("a", []), b = synthetic("b", []);
    const input = [b, a];
    expect(orderEvents(input).map(event => event.id)).toEqual(["a", "b"]);
    expect(input).toEqual([b, a]);
    expect(orderEvents([...FOUNDRY_LEDGER].reverse())).toEqual(FOUNDRY_LEDGER);
  });
  it("preserves interval precision and applies uncertainty only at its end", () => {
    expect(dateBounds({ kind: "month", month: "2026-02" })).toEqual([dayTime("2026-02-01"), dayTime("2026-02-28")]);
    expect(dateBounds({ kind: "quarter", year: 2026, quarter: 3 })).toEqual([dayTime("2026-07-01"), dayTime("2026-09-30")]);
    expect(dateLabel({ kind: "quarter", year: 2026, quarter: 3 })).toBe("Q3 2026");
    expect(stateAt("2026-04-29").financial["grant-receipt"]).toBeUndefined();
    expect(stateAt("2026-04-30").financial["grant-receipt"]).toBe(12800000);
    // On the water per the August 11 call; landed only at the end of the disclosed quarter.
    expect(stateAt("2026-08-10").routes.bolivia).toBe("prepared");
    expect(stateAt("2026-09-29").routes.bolivia).toBe("in-transit");
    expect(stateAt("2026-09-30").routes.bolivia).toBe("arrived");
  });
  it("reports open date windows without applying them", () => {
    expect(pendingEvents(dayTime("2026-06-30"), FOUNDRY_LEDGER).map(event => event.id)).not.toContain("bolivia-arrival");
    expect(pendingEvents(dayTime("2026-07-01"), FOUNDRY_LEDGER).map(event => event.id)).toContain("bolivia-arrival");
    expect(pendingEvents(dayTime("2026-09-29"), FOUNDRY_LEDGER).map(event => event.id)).toEqual(expect.arrayContaining(["bolivia-arrival", "dla-3-4-delivered"]));
    expect(pendingEvents(dayTime("2026-09-30"), FOUNDRY_LEDGER)).toEqual([]);
    expect(pendingEvents(dayTime("2026-07-15"), FOUNDRY_LEDGER).every(event => event.evidence !== "target")).toBe(true);
  });
  it("rejects invalid dates, ranges and masses", () => {
    expect(() => dayTime("2026-02-30")).toThrow();
    expect(() => dateBounds({ kind: "month", month: "2026-13" })).toThrow();
    expect(() => dateBounds({ kind: "range", start: "2026-04-02", end: "2026-04-01" })).toThrow();
    expect(() => reconstruct(NaN, FOUNDRY_LEDGER)).toThrow();
    expect(() => kilograms({ value: -1, unit: "lb", basis: "feedstock" })).toThrow();
  });
});
describe("material units and operation boundaries", () => {
  it("converts US short tons, metric tonnes and pounds without guessing unspecified tons", () => {
    expect(kilograms({ value: 1, unit: "short-ton", basis: "feedstock" })).toBeCloseTo(907.18474, 5);
    expect(kilograms({ value: 1, unit: "metric-tonne", basis: "feedstock" })).toBe(1000);
    expect(kilograms({ value: 2000, unit: "lb", basis: "finished-product" })).toBeCloseTo(907.18474, 5);
    expect(kilograms({ value: 230, unit: "source-ton-unspecified", basis: "unspecified" })).toBeNull();
  });
  it("separates acquisition, commissioning, commissioned and operating", () => {
    expect(stateAt("2026-01-15").facilities.radersburg.status).toBe("unknown");
    expect(stateAt("2026-01-16").facilities.radersburg.status).toBe("acquired");
    expect(stateAt("2026-07-07").facilities.radersburg.status).toBe("commissioning");
    expect(stateAt("2026-08-11").facilities.radersburg.status).toBe("commissioned");
    expect(stateAt("2026-08-16").facilities.radersburg.status).toBe("commissioned");
    expect(stateAt("2026-08-17").facilities.radersburg.status).toBe("operating");
    expect(stateAt("2026-09-30").facilities.radersburg.status).toBe("operating");
    expect(stateAt("2025-04-29").facilities.madero.status).toBe("unknown");
    expect(stateAt("2025-04-30").facilities.madero.status).toBe("operating");
    expect(stateAt("2026-10-25").facilities["nolan-creek"].status).toBe("acquired");
    expect(stateAt("2026-10-26").facilities["nolan-creek"].status).toBe("bulk-sampling");
  });
  it("keeps capacity as an unspecified-basis nameplate, never output", () => {
    const state = stateAt("2026-09-30");
    for (const [facility, value] of [["expansion", 230], ["legacy", 75]] as const) {
      const nameplate = state.facilities[facility].nameplate!;
      expect(nameplate).toMatchObject({ kind: "nameplate", period: "month", value, unit: "source-ton-unspecified", basis: "unspecified" });
      expect(kilograms(nameplate)).toBeNull();
    }
    expect(state.facilities.expansion.functionalLines).toBeNull();
    expect(state.actualOutput).toBeNull();
    expect(stateAt("2026-05-14").facilities.expansion.functionalLinesAsOf).toBe(formatDay(dayTime("2026-05-14")));
  });
  it("never turns ore, stockpile or arrival observations into product", () => {
    const state = stateAt("2026-09-30");
    expect(state.observations["hill-haul"].mass).toMatchObject({ value: 576, unit: "source-ton-unspecified", basis: "feedstock" });
    expect(kilograms(state.observations["hill-haul"].mass!)).toBeNull();
    expect(state.observations["hill-haul"].location).toBe("Radersburg");
    expect(state.observations["radersburg-stockpile"].mass).toMatchObject({ value: 400000, unit: "lb", basis: "unspecified", atLeast: true });
    expect(state.observations["bolivia-arrival"].mass).toBeNull();
    expect(Object.values(state.observations).every(observation => observation.stage === "raw")).toBe(true);
  });
  it("excludes targets from factual business state", () => {
    const event = synthetic("target", [{ kind: "facility", facility: "expansion", status: "operating", functionalLines: 9 }], "target");
    expect(reconstruct(dayTime("2026-10-01"), [event]).facilities.expansion.status).toBe("unknown");
    const july = stateAt("2026-07-31");
    expect(july.applied).not.toContain("nine-furnace-target");
    expect(july.facilities.expansion).toMatchObject({ status: "commissioning", functionalLines: 3 });
  });
});
describe("delivery accounting", () => {
  it("keeps delivery, acceptance, revenue recognition and payment independent", () => {
    expect(ledgerAt("2026-06-29").delivered.value).toBeNull();
    const june = ledgerAt("2026-06-30"), july = ledgerAt("2026-07-31");
    expect(june.delivered.value?.amount).toBe(2600000);
    expect(june.accepted.value).toBeNull();
    expect(june["revenue-recognized"].value).toBeNull();
    expect(july.accepted.value?.amount).toBe(2600000);
    expect(july["revenue-recognized"]).toMatchObject({ batches: ["dla-1-2"], value: { amount: 2600000 } });
    expect(july["revenue-recognized"].asOf).toEqual({ kind: "month", month: "2026-07" });
    for (const date of ["2026-07-31", "2026-09-30"]) expect(ledgerAt(date)["payment-collected"].value).toBeNull();
    expect(stateAt("2026-07-31").cash).toEqual(stateAt("2026-06-30").cash);
  });
  it("does not let acceptance imply recognized revenue or collected cash", () => {
    const state = reconstruct(dayTime("2026-01-03"), [synthetic("accepted-only", [delivery("x", ["1"], "accepted")])]);
    const ledger = deliveryLedger(state);
    expect(ledger.delivered.value?.amount).toBe(100);
    expect(ledger["revenue-recognized"].value).toBeNull();
    expect(ledger["payment-collected"].value).toBeNull();
    expect(state.revenue.dla).toBeNull();
  });
  it("matches the September 30 schedule by status, with acceptance stated only for loads 1–2", () => {
    const ledger = ledgerAt("2026-09-30");
    expect(ledger.delivered).toMatchObject({ batches: ["dla-1-2", "dla-3-4"], pounds: 163000, value: { amount: 5100000, approximate: true } });
    expect(ledger.accepted.batches).toEqual(["dla-1-2"]);
    expect(ledger["in-transit"]).toMatchObject({ batches: ["dla-5-7"], pounds: 113000, value: { amount: 3600000 } });
    expect(ledger.produced).toMatchObject({ batches: ["dla-10-lot-10", "dla-8", "dla-9"], pounds: 100000 });
    expect(ledger.produced.value?.amount).toBeCloseTo(3130000, 0);
    expect(ledger["in-production"]).toMatchObject({ batches: ["dla-10-lot-11"], pounds: 20000, value: { amount: 470000 } });
  });
  it("neither drops nor double-counts a batch against the published table total", () => {
    const ledger = ledgerAt("2026-09-30");
    const custody = (["in-production", "produced", "in-transit", "delivered"] as const).map(status => ledger[status]);
    expect(custody.reduce((sum, column) => sum + column.pounds!, 0)).toBe(SEPTEMBER_SCHEDULE_TOTAL.pounds);
    expect(custody.reduce((sum, column) => sum + column.value!.amount, 0)).toBeCloseTo(SEPTEMBER_SCHEDULE_TOTAL.value, 0);
    expect(new Set(custody.flatMap(column => column.batches)).size).toBe(custody.flatMap(column => column.batches).length);
  });
  it("lets repeated snapshots confirm a status without moving its date or adding value", () => {
    const batch = stateAt("2026-09-30").deliveries["dla-1-2"];
    expect(batch.evidence.delivered?.when).toEqual({ kind: "month", month: "2026-06" });
    expect(batch.evidence.delivered?.confirmedBy).toEqual(["expansion-update", "dla-q3-schedule"]);
    expect(ledgerAt("2026-08-11").delivered.value?.amount).toBe(2600000);
  });
  it("applies published revisions to quantities while keeping custody snapshots dated", () => {
    const august = ledgerAt("2026-08-20");
    expect(august["in-transit"]).toMatchObject({ batches: ["dla-3-4"], value: { amount: 2600000 }, asOf: { kind: "day", date: "2026-08-11" } });
    expect(august.produced).toMatchObject({ batches: ["dla-5-7"], pounds: 126000, value: { amount: 3970000 } });
    expect(stateAt("2026-09-30").deliveries["dla-3-4"].value?.amount).toBe(2500000);
    expect(stateAt("2026-09-30").deliveries["dla-5-7"].mass?.value).toBe(113000);
  });
  it("keeps recognized revenue at its stated amount when goods value is later restated", () => {
    const events = [
      synthetic("delivered", [delivery("x", ["1"], "delivered", 260)], "filing", "2026-01-02"),
      synthetic("recognized", [delivery("x", ["1"], "revenue-recognized", 260)], "filing", "2026-01-03"),
      synthetic("restated", [delivery("x", ["1"], "delivered", 250)], "filing", "2026-01-04"),
    ];
    const ledger = deliveryLedger(reconstruct(dayTime("2026-01-05"), events));
    expect(ledger.delivered.value?.amount).toBe(250);
    expect(ledger["revenue-recognized"].value?.amount).toBe(260);
    const unstated = deliveryLedger(reconstruct(dayTime("2026-01-05"), [synthetic("paid", [delivery("y", ["2"], "payment-collected", null)])]));
    expect(unstated["payment-collected"]).toMatchObject({ batches: ["y"], value: null });
  });
  it("rejects batches whose shipments overlap or change", () => {
    expect(() => reconstruct(dayTime("2026-01-03"), [synthetic("a", [delivery("a", ["1", "2"], "delivered"), delivery("b", ["2"], "delivered")])])).toThrow(/already counted/);
    expect(() => reconstruct(dayTime("2026-01-03"), [synthetic("a", [delivery("a", ["1"], "produced"), delivery("a", ["1", "2"], "delivered")])])).toThrow(/changed its shipments/);
  });
  it("never mixes DLA delivery value into consolidated antimony revenue", () => {
    const state = stateAt("2026-09-30");
    expect(state.revenue.antimony).toMatchObject({ value: 11422600, asOf: "2026-06-30" });
    expect(state.revenue.dla).toMatchObject({ value: 0, asOf: "2026-06-30" });
    expect(reconstruct(dayTime("2026-09-30"), FOUNDRY_LEDGER.filter(event => !event.effects.some(effect => effect.kind === "delivery"))).revenue).toEqual(state.revenue);
  });
  it("does not add contract awards, cash flows or capex to recognized sales", () => {
    const kinds = ["grant-award", "grant-receipt", "financing-receipt", "capex-paid", "operating-payment", "customer-payment", "order"] as const;
    const state = reconstruct(dayTime("2026-01-03"), kinds.map(kind => synthetic(kind, [{ kind: "financial", classification: kind, amount: 100 }])));
    expect(state.cash).toBeNull(); expect(state.revenue.company).toBeNull();
    for (const kind of kinds) expect(state.financial[kind]).toBe(100);
  });
  it("replaces cumulative reports instead of adding overlapping periods", () => {
    expect(stateAt("2026-03-31").revenue.antimony?.value).toBe(5554943);
    expect(stateAt("2026-06-30").revenue.antimony?.value).toBe(11422600);
    expect(stateAt("2026-06-30").cash?.value).toBe(41434379);
    expect(stateAt("2026-04-30").cash?.value).toBe(3220400); // receipt cannot estimate daily cash
  });
});
describe("deterministic reconstruction and seeking", () => {
  it("reconstructs backward and forward with no double counts", () => {
    const end = stateAt("2026-09-30");
    for (const date of ["2026-06-30", "2026-01-01", "2026-08-25", "2026-03-31"]) stateAt(date);
    expect(stateAt("2026-09-30")).toEqual(end);
    expect(reconstruct(dayTime("2026-09-30"), [...FOUNDRY_LEDGER].reverse())).toEqual(end);
    expect(stateAt("2026-01-01").deliveries).toEqual({});
    expect(stateAt("2026-01-01").revenue.antimony).toBeNull();
  });
  it("isolates crossing notifications from reconstruction", () => {
    const before = dayTime("2026-06-29"), after = dayTime("2026-08-12");
    const crossing = crossedEvents(before, after, FOUNDRY_LEDGER);
    expect(new Set(crossing.map(event => event.id)).size).toBe(crossing.length);
    expect(crossedEvents(after, before, FOUNDRY_LEDGER)).toEqual([]);
    expect(crossedEvents(after, after, FOUNDRY_LEDGER)).toEqual([]);
    expect(crossing.every(event => effectiveTime(event) > before && effectiveTime(event) <= after)).toBe(true);
    expect(crossing.some(event => event.evidence === "target")).toBe(false);
  });
});
