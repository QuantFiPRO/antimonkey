import { dateBounds, dateLabel } from "../../../operations/production/model";
import type { RouteProgress } from "../../../operations/playback/routes/routes";
import type { Capacity, FacilityStatus, FoundryState, HistoricalDate, HistoricalEvent, RouteId } from "../../../operations/types";

export const evidenceLabel = (evidence: HistoricalEvent["evidence"]) => ({
  filing: "SEC filing", "company-disclosure": "Company disclosure", "official-announcement": "Official announcement", "management-statement": "Management statement", target: "Company target",
  scenario: "Model scenario",
}[evidence]);

export const FACILITY_LABEL: Record<FacilityStatus, string> = {
  unknown: "No disclosure yet", planned: "Planned", construction: "Under construction", acquired: "Acquired", commissioning: "Commissioning",
  commissioned: "Commissioned", operating: "Operating", "ramp-up": "Start-up / ramp-up", "bulk-sampling": "Exploration bulk sampling",
};
export const capacityLabel = (capacity: Capacity) => `≈${capacity.value} tons a month (ton type not stated)`;
export type EventCategory = "facility" | "material" | "accounting";
export function eventCategory(event: HistoricalEvent): EventCategory {
  if (event.effects.some(effect => ["delivery", "revenue-report", "cash-report", "financial", "capital-commitment"].includes(effect.kind))) return "accounting";
  if (event.effects.some(effect => effect.kind === "route" || effect.kind === "material-observation")) return "material";
  return "facility";
}
export const isImprecise = (event: HistoricalEvent) => event.when.kind !== "day";
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** A date that fits on one line of a compact card: "Aug 12 – Sep 30, 2026" for a range within one year. */
export function compactDateLabel(when: HistoricalDate): string {
  if (when.kind !== "range" || when.label) return dateLabel(when);
  const [start, end] = dateBounds(when), sameYear = new Date(start).getUTCFullYear() === new Date(end).getUTCFullYear();
  if (!sameYear) return dateLabel(when);
  const sameMonth = new Date(start).getUTCMonth() === new Date(end).getUTCMonth();
  const year = new Date(end).getUTCFullYear();
  return sameMonth ? `${SHORT_DAY.format(start)}–${new Date(end).getUTCDate()}, ${year}` : `${SHORT_DAY.format(start)} – ${SHORT_DAY.format(end)}, ${year}`;
}
export const plannedLabel = (event: HistoricalEvent) => (event.evidence === "scenario" ? "Scenario" : "Planned");

/** What the selected route can show at this date, in a few words. */
export function routeStatus(route: RouteId, state: FoundryState, progress: RouteProgress): string {
  if (route === "purchased") return state.facilities.expansion.installedFurnaces === null ? "Documented · through the legacy plant" : "Documented route";
  if (route === "bolivia") {
    if (state.routes.bolivia === "arrived" || state.routes.bolivia === "processing") return "Landed during Q3";
    if (state.routes.bolivia === "in-transit") return progress.window ? "At sea · Q3 arrival window" : "At sea";
    if (state.routes.bolivia === "prepared") return progress.window ? "Shipment prepared · Q3 window" : "First shipment prepared";
    return "No disclosure yet";
  }
  if (state.routes.stibnite === "processing") return "Processing begun · off-site";
  if (progress.reachable > 0) return "Ore at Radersburg · off-site";
  return state.facilities.radersburg.status === "unknown" ? "No disclosure yet" : `Mill ${FACILITY_LABEL[state.facilities.radersburg.status].toLowerCase()} · off-site`;
}
