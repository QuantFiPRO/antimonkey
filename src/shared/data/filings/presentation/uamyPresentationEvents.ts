import type { UamyTimelineEvent } from "../../editorial/timeline/timelineEvents";
import { presentationSlideUrl } from "./uamyPresentation";

const detail = (slide: number, text: string) => `${text} Source: August 12, 2026 investor presentation, slide ${slide}. ${presentationSlideUrl(slide)}`;

/** Preserve the source's temporal precision. Roadmap years and shipment windows
 * remain targets; no synthetic day is inserted into the Calendar database. */
export const UAMY_PRESENTATION_EVENTS: readonly UamyTimelineEvent[] = [
  { when: { kind: "year", year: 1968 }, title: "US Antimony Founded", certainty: "confirmed", detail: detail(3, "Company founding year; no founding day supplied.") },
  { when: { kind: "year", year: 2012 }, title: "UAMY NYSE Listing", certainty: "confirmed", detail: detail(3, "Initial NYSE-family listing under UAMY, distinct from the March 2026 NYSE Classic uplisting.") },
  { when: { kind: "range", start: "2023-07-01", end: "2023-09-30" }, title: "Company Turnaround Begins", certainty: "confirmed", detail: detail(3, "The source specifies Q3 2023; the quarter's full range is retained.") },
  { when: { kind: "year", year: 2024 }, title: "Management Team Rebuilt", certainty: "confirmed", detail: detail(3, "New management installed at all levels in 2024; does not change current Leadership roles.") },
  { when: { kind: "month", month: "2025-04" }, title: "Madero Smelter Restart", certainty: "confirmed", detail: detail(16, "April restart; slide 3 identifies the Madero reopening as a 2025 milestone.") },
  { when: { kind: "day", date: "2026-03-11" }, title: "NYSE Classic Uplisting", certainty: "confirmed", detail: detail(16, "Completed uplisting from NYSE American to the NYSE Classic board.") },
  { when: { kind: "month", month: "2026-03" }, title: "DIBC Proposals Submitted", certainty: "confirmed", detail: detail(20, "Three proposals submitted in March and accepted for potential RFP; no submission deadline or award date was provided. The printed universal-concentrator amount conflicts with its component funding, so it is not treated as an award total.") },
  { when: { kind: "range", start: "2026-04-01", end: "2026-09-30" }, title: "Radersburg Commissioning Window", certainty: "confirmed", detail: detail(5, "Q2–Q3 2026 window as printed in the presentation. The August 11 operating update already reports the mill commissioned; this is historical context, not a new commissioning deadline.") },
  { when: { kind: "day", date: "2026-04-10" }, title: "Fostung Technical Report Filed", certainty: "confirmed", detail: detail(11, "The presentation cites April 10 filing of the S-K 1300 technical report, effective January 31 and dated March 24. Promotional gross-metal values are not mine valuations.") },
  { when: { kind: "day", date: "2026-05-15" }, title: "AGP Coverage · $13.60", certainty: "confirmed", detail: detail(25, "Historical report date, BUY rating and $13.60 target as listed by USAC. Later analyst changes take precedence for a current target.") },
  { when: { kind: "day", date: "2026-05-18" }, title: "H.C. Wainwright · $11.75", certainty: "confirmed", detail: detail(25, "Historical report date, BUY rating and $11.75 target; the existing August price-target cut remains intact.") },
  { when: { kind: "day", date: "2026-06-29" }, title: "B. Riley Coverage · $13", certainty: "confirmed", detail: detail(25, "Historical report date, BUY rating and $13 target as listed by USAC; not a live price target.") },
  { when: { kind: "day", date: "2026-07-01" }, title: "William Blair · $14", certainty: "confirmed", detail: detail(25, "Historical report date, BUY rating and $14 target as listed by USAC; not a live price target.") },
  { when: { kind: "range", start: "2026-10-01", end: "2026-10-31" }, title: "Bolivia Test Cargo · October Target", certainty: "target", detail: detail(9, "Additional Bolivian sources under negotiations; 18 metric tons for testing expected in port at the end of October. Arrival and contract completion are unconfirmed.") },
  { when: { kind: "year", year: 2027 }, title: "Nolan Creek Resource Report", certainty: "target", detail: detail(21, "2027 roadmap target only; no publication day, resource quantity or report completion is disclosed.") },
  { when: { kind: "year", year: 2027 }, title: "Cobalt Funding Roadmap", certainty: "target", detail: detail(21, "Apply for a cobalt award with DoW; an application is not an award. No amount, decision date or funded development is established.") },
  { when: { kind: "year", year: 2027 }, title: "Hydromet Production · Deck Target", certainty: "target", detail: detail(21, "The August roadmap targets commercial production and facility ramp-up in 2027. Earlier management discussed 2028; the app's existing completion targets remain separately visible. Neither schedule confirms operations.") },
  { when: { kind: "year", year: 2027 }, title: "Domestic Antimony Growth Target", certainty: "target", detail: detail(21, "Increased domestic production is a roadmap objective, without a promised output quantity.") },
];
