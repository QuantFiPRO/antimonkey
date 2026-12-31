/** Public-safe domain contracts. Geometry and playback never write business facts. */
export type HistoricalDate =
  | { readonly kind: "day"; readonly date: string }
  | { readonly kind: "month"; readonly month: string }
  | { readonly kind: "quarter"; readonly year: number; readonly quarter: 1 | 2 | 3 | 4 }
  /** `label` names a window the source describes in words ("mid-October"); the bounds stay exact. */
  | { readonly kind: "range"; readonly start: string; readonly end: string; readonly label?: string };

/**
 * `target` is a plan the company or its partner stated; `scenario` is this model's own explicitly
 * labelled assumption where no date was stated. Neither is ever applied to reconstructed state.
 */
export type Evidence = "filing" | "company-disclosure" | "official-announcement" | "management-statement" | "target" | "scenario";
export type MassUnit = "lb" | "short-ton" | "metric-tonne" | "source-ton-unspecified";
/** `unspecified` is used when a disclosure gives a tonnage without saying what was weighed. */
export type MaterialBasis = "feedstock" | "contained-antimony" | "finished-product" | "unspecified";
export interface Mass { readonly value: number; readonly unit: MassUnit; readonly basis: MaterialBasis; readonly approximate?: boolean; /** "in excess of" — a floor, not an estimate. */ readonly atLeast?: boolean }
/** A rate a plant is described as able to reach. Never an observation of output. */
export interface Capacity extends Mass { readonly kind: "nameplate"; readonly period: "month" }
export interface Money { readonly amount: number; readonly currency: "USD"; readonly approximate: boolean }
export interface Source { readonly title: string; readonly url: string; readonly published: string; readonly locator: string }
export type FacilityId = "legacy" | "expansion" | "madero" | "radersburg" | "stibnite-hill" | "nolan-creek" | "idaho-jv";
export type FacilityStatus = "unknown" | "planned" | "construction" | "acquired" | "commissioning" | "commissioned" | "operating" | "ramp-up" | "bulk-sampling";
export type RouteId = "purchased" | "bolivia" | "stibnite";
export type RouteStatus = "undocumented" | "documented" | "prepared" | "in-transit" | "arrived" | "processing";
export type MaterialStage = "raw" | "processing" | "refining" | "finished" | "in-transit" | "delivered";
export type FinancialClass = "grant-award" | "grant-receipt" | "financing-receipt" | "capex-paid" | "operating-payment" | "customer-payment" | "order";
/**
 * Independent delivery facts. Each needs its own evidence: an accepted delivery
 * does not establish when (or whether) revenue was recognized or cash collected.
 */
export type DeliveryStatus = "in-production" | "produced" | "in-transit" | "delivered" | "accepted" | "revenue-recognized" | "payment-collected";
export interface Measurement { readonly value: number; readonly asOf: string; readonly sourceId: string; readonly approximate?: boolean }
export type EventEffect =
  | { readonly kind: "facility"; readonly facility: FacilityId; readonly status: FacilityStatus; readonly installedFurnaces?: number; readonly functionalLines?: number | null; readonly nameplate?: Capacity }
  | { readonly kind: "route"; readonly route: RouteId; readonly status: RouteStatus }
  | { readonly kind: "material-observation"; readonly id: string; readonly route: RouteId; readonly stage: MaterialStage; readonly location: string; readonly mass: Mass | null }
  /**
   * One snapshot of one status for a stable batch, dated by its event. `reported` keeps the
   * published wording. `shipments` may never overlap another batch.
   */
  | { readonly kind: "delivery"; readonly batch: string; readonly shipments: readonly string[]; readonly status: DeliveryStatus; readonly reported: string; readonly mass: Mass | null; readonly value: Money | null }
  | { readonly kind: "revenue-report"; readonly scope: "company" | "antimony" | "dla"; readonly ytd: number; readonly through: string }
  | { readonly kind: "cash-report"; readonly balance: number; readonly asOf: string }
  | { readonly kind: "financial"; readonly classification: FinancialClass; readonly amount: number; readonly approximate?: boolean }
  | { readonly kind: "capital-commitment"; readonly amount: number; readonly incurred: number; readonly approximate: boolean };

export interface HistoricalEvent {
  readonly id: string;
  readonly when: HistoricalDate;
  readonly sourceId: string;
  readonly evidence: Evidence;
  readonly title: string;
  readonly detail: string;
  /** Marked on the playback timeline. */
  readonly milestone: boolean;
  /** Marked on the timeline but never raised as a notice. */
  readonly quiet?: boolean;
  /**
   * A window event normally notifies when its window closes (its effective time). "start" raises
   * the notice as playback enters the window instead: a visit the source dates only to "last
   * week" is announced while it is drawn, not after. Effects still apply at the window's end.
   */
  readonly notice?: "start";
  readonly effects: readonly EventEffect[];
}
export interface FacilityState { status: FacilityStatus; installedFurnaces: number | null; functionalLines: number | null; functionalLinesAsOf: string | null; nameplate: Capacity | null }
/**
 * The first evidence of a status. Later repeats confirm it without moving its date. `value` is the
 * amount published with this status (e.g. revenue recognized), never inherited from goods value.
 */
export interface StatusEvidence { readonly when: HistoricalDate; readonly sourceId: string; readonly eventId: string; readonly reported: string; readonly value: Money | null; readonly confirmedBy: readonly string[] }
export interface DeliveryBatch {
  batch: string;
  shipments: readonly string[];
  mass: Mass | null;
  value: Money | null;
  evidence: Partial<Record<DeliveryStatus, StatusEvidence>>;
}
export interface FoundryState {
  at: number;
  facilities: Record<FacilityId, FacilityState>;
  routes: Record<RouteId, RouteStatus>;
  observations: Record<string, Extract<EventEffect, { kind: "material-observation" }>>;
  deliveries: Record<string, DeliveryBatch>;
  revenue: Record<"company" | "antimony" | "dla", Measurement | null>;
  cash: Measurement | null;
  financial: Partial<Record<FinancialClass, number>>;
  capital: Extract<EventEffect, { kind: "capital-commitment" }> | null;
  /** No disclosure in this dataset measures site output. The type keeps it that way. */
  actualOutput: null;
  applied: string[];
}
