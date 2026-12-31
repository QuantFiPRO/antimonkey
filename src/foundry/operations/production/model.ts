import type { DeliveryBatch, DeliveryStatus, FacilityId, FoundryState, HistoricalDate, HistoricalEvent, Mass, Measurement, Money } from "../types";

export const DAY_MS = 86_400_000;
export function dayTime(day: string): number {
  const time = Date.parse(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day) {
    throw new Error(`Invalid historical date: ${day}`);
  }
  return time;
}
/** Uncertain events take effect at the END of their disclosed interval. Never invent a day. */
export function dateBounds(when: HistoricalDate): readonly [number, number] {
  switch (when.kind) {
    case "day": return [dayTime(when.date), dayTime(when.date)];
    case "month": {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(when.month)) throw new Error("Invalid historical month");
      const [year, month] = when.month.split("-").map(Number);
      return [Date.UTC(year, month - 1, 1), Date.UTC(year, month, 0)];
    }
    case "quarter": {
      if (!Number.isInteger(when.year) || ![1, 2, 3, 4].includes(when.quarter)) throw new Error("Invalid historical quarter");
      return [Date.UTC(when.year, (when.quarter - 1) * 3, 1), Date.UTC(when.year, when.quarter * 3, 0)];
    }
    case "range": {
      const bounds = [dayTime(when.start), dayTime(when.end)] as const;
      if (bounds[1] < bounds[0]) throw new Error("Historical range ends before it starts");
      return bounds;
    }
  }
}
export const effectiveTime = (event: HistoricalEvent) => dateBounds(event.when)[1];
/** When a milestone is announced and marked: its effective time, or the start of its window for `notice: "start"`. */
export const noticeTime = (event: Pick<HistoricalEvent, "when" | "notice">) => dateBounds(event.when)[event.notice === "start" ? 0 : 1];
/** A stated plan or a labelled scenario assumption: shown as planned, never applied as fact. */
export const isPlanned = (event: Pick<HistoricalEvent, "evidence">) => event.evidence === "target" || event.evidence === "scenario";
export const formatDay = (time: number) => new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(time);
export function dateLabel(when: HistoricalDate): string {
  switch (when.kind) {
    case "day": return formatDay(dayTime(when.date));
    case "month": return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(dateBounds(when)[0]);
    case "quarter": return `Q${when.quarter} ${when.year}`;
    case "range": return when.label ?? `${formatDay(dayTime(when.start))} – ${formatDay(dayTime(when.end))}`;
  }
}
export function orderEvents(events: readonly HistoricalEvent[]): HistoricalEvent[] {
  return [...events].sort((a, b) => effectiveTime(a) - effectiveTime(b) || a.id.localeCompare(b.id, "en"));
}
export function kilograms(mass: Mass): number | null {
  if (!Number.isFinite(mass.value) || mass.value < 0) throw new Error("Invalid material mass");
  switch (mass.unit) {
    case "lb": return mass.value * 0.45359237;
    case "short-ton": return mass.value * 907.18474;
    case "metric-tonne": return mass.value * 1000;
    case "source-ton-unspecified": return null;
  }
}

export function reconstruct(at: number, ledger: readonly HistoricalEvent[]): FoundryState {
  if (!Number.isFinite(at)) throw new Error("Invalid playhead");
  const blank = () => ({ status: "unknown" as const, installedFurnaces: null, functionalLines: null, functionalLinesAsOf: null, nameplate: null });
  const state: FoundryState = {
    at, facilities: { legacy: blank(), expansion: blank(), madero: blank(), radersburg: blank(), "stibnite-hill": blank(), "nolan-creek": blank(), "idaho-jv": blank() },
    routes: { purchased: "undocumented", bolivia: "undocumented", stibnite: "undocumented" },
    observations: {}, deliveries: {}, revenue: { company: null, antimony: null, dla: null },
    cash: null, financial: {}, capital: null, actualOutput: null, applied: [],
  };
  // Replay facts from scratch. Seeking and rendering have no accumulated accounting state.
  for (const event of orderEvents(ledger)) {
    if (effectiveTime(event) > at || isPlanned(event)) continue;
    state.applied.push(event.id);
    const measurement = (value: number, asOf: string, approximate?: boolean): Measurement => ({ value, asOf, sourceId: event.sourceId, approximate });
    for (const effect of event.effects) {
      switch (effect.kind) {
        case "facility": {
          const facility = state.facilities[effect.facility];
          facility.status = effect.status;
          if (effect.installedFurnaces !== undefined) facility.installedFurnaces = effect.installedFurnaces;
          if (effect.functionalLines !== undefined) {
            facility.functionalLines = effect.functionalLines;
            // The observation belongs to the day it was reported, not to the whole window it describes.
            facility.functionalLinesAsOf = effect.functionalLines === null ? null : formatDay(effectiveTime(event));
          }
          if (effect.nameplate !== undefined) facility.nameplate = effect.nameplate;
          break;
        }
        case "route": state.routes[effect.route] = effect.status; break;
        case "material-observation": state.observations[effect.id] = effect; break;
        case "delivery": {
          // A repeated snapshot updates its stable batch; it never adds a second delivery.
          const batch: DeliveryBatch = state.deliveries[effect.batch] ?? { batch: effect.batch, shipments: effect.shipments, mass: null, value: null, evidence: {} };
          if (batch.shipments.join() !== effect.shipments.join()) throw new Error(`Batch ${effect.batch} changed its shipments`);
          for (const other of Object.values(state.deliveries)) {
            if (other.batch !== effect.batch && other.shipments.some(shipment => effect.shipments.includes(shipment))) {
              throw new Error(`Shipments in ${effect.batch} are already counted by ${other.batch}`);
            }
          }
          state.deliveries[effect.batch] = {
            // Quantities take the latest published revision; a status keeps the date it was first evidenced.
            ...batch, mass: effect.mass ?? batch.mass, value: effect.value ?? batch.value,
            evidence: { ...batch.evidence, [effect.status]: batch.evidence[effect.status]
              ? { ...batch.evidence[effect.status]!, value: effect.value ?? batch.evidence[effect.status]!.value, confirmedBy: [...batch.evidence[effect.status]!.confirmedBy, event.id] }
              : { when: event.when, sourceId: event.sourceId, eventId: event.id, reported: effect.reported, value: effect.value, confirmedBy: [] } },
          };
          break;
        }
        case "revenue-report": state.revenue[effect.scope] = measurement(effect.ytd, effect.through); break;
        case "cash-report": state.cash = measurement(effect.balance, effect.asOf); break;
        // Cash flows are classified but cannot reconstruct a daily cash balance from an incomplete ledger.
        case "financial": state.financial[effect.classification] = (state.financial[effect.classification] ?? 0) + effect.amount; break;
        case "capital-commitment": state.capital = effect; break;
      }
    }
  }
  return state;
}
export const DELIVERY_STATUSES: readonly DeliveryStatus[] = ["in-production", "produced", "in-transit", "delivered", "accepted", "revenue-recognized", "payment-collected"];
/** Physical custody only moves forward. Revenue and payment are not on this ladder. */
const CUSTODY: readonly DeliveryStatus[] = ["in-production", "produced", "in-transit", "delivered", "accepted"];
/** Where a batch is now. These columns are snapshots; the rest accumulate. */
export const SNAPSHOT_STATUSES: readonly DeliveryStatus[] = ["in-production", "produced", "in-transit"];
/** Money events: their column sums the amount stated for that status, not the goods value. */
const MONEY_STATUSES: readonly DeliveryStatus[] = ["revenue-recognized", "payment-collected"];
/** The furthest evidenced custody step. */
export function custodyStatus(batch: DeliveryBatch): DeliveryStatus | null {
  for (let i = CUSTODY.length - 1; i >= 0; i--) if (batch.evidence[CUSTODY[i]]) return CUSTODY[i];
  return null;
}
/** Does the evidence support this status? Formal acceptance is an act on a delivered batch; nothing implies revenue or cash. */
export function batchHas(batch: DeliveryBatch, status: DeliveryStatus): boolean {
  if (batch.evidence[status]) return true;
  return status === "delivered" && !!batch.evidence.accepted;
}
export interface DeliveryColumn { status: DeliveryStatus; value: Money | null; pounds: number | null; batches: string[]; asOf: HistoricalDate | null }
/**
 * Per-status totals over stable batches. In-production, produced and in-transit are
 * custody snapshots: a batch leaves them once later evidence moves it on. Every other
 * column counts the batches whose evidence supports that status. An empty column is
 * UNKNOWN, not zero.
 */
export function deliveryLedger(state: FoundryState): Record<DeliveryStatus, DeliveryColumn> {
  const batches = Object.values(state.deliveries).sort((a, b) => a.batch.localeCompare(b.batch, "en"));
  const column = (status: DeliveryStatus): DeliveryColumn => {
    const included = batches.filter(batch => SNAPSHOT_STATUSES.includes(status) ? custodyStatus(batch) === status : batchHas(batch, status));
    if (!included.length) return { status, value: null, pounds: null, batches: [], asOf: null };
    const values = included.map(batch => MONEY_STATUSES.includes(status) ? batch.evidence[status]!.value : batch.value), masses = included.map(batch => batch.mass);
    const dated = included.map(batch => (batch.evidence[status] ?? batch.evidence.accepted)!.when);
    const asOf = dated.reduce((latest, when) => dateBounds(when)[1] > dateBounds(latest)[1] ? when : latest, dated[0]);
    return {
      status, batches: included.map(batch => batch.batch), asOf,
      value: values.every(value => value !== null) ? { amount: values.reduce((sum, value) => sum + value.amount, 0), currency: "USD", approximate: values.some(value => value.approximate) } : null,
      pounds: masses.every(mass => mass?.unit === "lb") ? masses.reduce((sum, mass) => sum + mass!.value, 0) : null,
    };
  };
  return Object.fromEntries(DELIVERY_STATUSES.map(status => [status, column(status)])) as Record<DeliveryStatus, DeliveryColumn>;
}
/** Imprecise events whose disclosed interval contains the playhead but has not ended. */
export function pendingEvents(at: number, events: readonly HistoricalEvent[]) {
  return orderEvents(events).filter(event => event.when.kind !== "day" && !isPlanned(event) && dateBounds(event.when)[0] <= at && at < effectiveTime(event));
}
/** Crossings drive notifications only. They never apply financial effects. Plans and quiet markers never notify.
 * Ordered by notice time (a `notice: "start"` window is announced as it opens). */
export function crossedEvents(from: number, to: number, events: readonly HistoricalEvent[]) {
  return to <= from ? [] : orderEvents(events).filter(event => event.milestone && !event.quiet && !isPlanned(event) && noticeTime(event) > from && noticeTime(event) <= to)
    .sort((a, b) => noticeTime(a) - noticeTime(b));
}
/** The first day a facility is held or under way by actual (not planned) evidence, or null. */
export function facilitySince(facility: FacilityId, events: readonly HistoricalEvent[]): number | null {
  const first = orderEvents(events).find(event => !isPlanned(event) && event.effects.some(effect => effect.kind === "facility" && effect.facility === facility && effect.status !== "unknown"));
  return first ? effectiveTime(first) : null;
}
export function freezeDeep<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
}
