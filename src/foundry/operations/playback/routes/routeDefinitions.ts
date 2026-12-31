import { lower,rowFeedZ,rowLaunderZ,store,upper,type GroundPoint,type ZoneId } from "../../../procedural/terrain/layout/layout";
import type { RouteId } from "../../types";

/**
 * Material routes are illustrations of disclosed processes, not production records.
 * A parcel is a visual token: counts, spacing and speed are never inventory or throughput.
 */
export type MaterialForm = "purchased-feed" | "metal-flake" | "stibnite-ore" | "concentrate" | "molten" | "ingot" | "product-undisclosed";
/**
 * documented — a disclosure says this happened. stated — the company states the intended use.
 * illustrative — a plausible step drawn for clarity. unknown — the disclosures leave it open.
 */
export type StageCertainty = "documented" | "stated" | "illustrative" | "unknown";
export type RouteSite = "thompson-falls" | "stibnite-hill" | "radersburg" | "destination";
export interface StagePath {
  readonly points: readonly GroundPoint[];
  /** Waypoint where the material changes form mid-travel (e.g. molten metal reaching the moulds). */
  readonly switchAt?: number;
}
export interface RouteStage {
  readonly id: string;
  readonly label: string;
  readonly site: RouteSite;
  readonly zones: readonly ZoneId[];
  readonly certainty: StageCertainty;
  /** Ledger event that documents this stage. Until it applies, material never reaches the stage. */
  readonly activatedBy: string;
  readonly travel: number;
  readonly dwell: number;
  readonly form: MaterialForm;
  readonly switchForm?: MaterialForm;
  readonly dwellForm?: MaterialForm;
  readonly path: StagePath;
  /** The legacy-plant variant used before the expansion's furnaces were installed. */
  readonly legacyPath?: StagePath;
  readonly note: string;
}
export interface RouteEndpoint { readonly label: string; readonly certainty: StageCertainty }
export interface ProcessRoute {
  readonly id: RouteId;
  readonly title: string;
  readonly material: string;
  readonly color: string;
  readonly scene: "thompson-falls" | "off-site";
  readonly origin: RouteEndpoint;
  readonly destinations: readonly RouteEndpoint[];
  /** Null when the split between destinations is undisclosed. */
  readonly allocation: string | null;
  readonly evidence: readonly string[];
  readonly stages: readonly RouteStage[];
  readonly summary: string;
}

/** How solid material tokens are drawn: reported history versus a ghosted projection. */
export const FLOW_OPACITY = { reported: 1, forecast: 0.32 } as const;
/** One illustrative cycle lasts 24 historical days. No production rate is implied. */
export const CYCLE_DAYS = 24;
export const ROUTE_ORDER: readonly RouteId[] = ["purchased", "bolivia", "stibnite"];

/** Named stops on the Thompson Falls site (art-directed, see layout). */
const AT = {
  scale: upper(-27, 2.6), unload: upper(-17.5, -0.2), aisle: upper(-6, 0.4), bags: upper(2, 0.2), back: upper(-9, 1),
  rampTop: [-56, -29.6] as GroundPoint, prep: [-50, -14.6] as GroundPoint, prepEast: [-45, -14.6] as GroundPoint,
  leanTo: [-33.6, -14.6] as GroundPoint, feed: [-29.2, -14.6] as GroundPoint,
  f4: [-24, -10] as GroundPoint, f1: [-24, -16.5] as GroundPoint, legacy: [-49.5, -4] as GroundPoint, legacyCast: [-52.5, 0.6] as GroundPoint,
  castEnd: [29, -4] as GroundPoint, finished: [35.6, -9.6] as GroundPoint, dispatch: lower(36.5, 0.6),
  flake: store(-2, 2), refiningNorth: [12.8, -8.2] as GroundPoint, finishedNorth: [34.4, -13.4] as GroundPoint,
};
const purchased: ProcessRoute = {
  id: "purchased", title: "Purchased feedstock", material: "Purchased antimony feed · supplier, grade and form not modeled", color: "#f01414",
  scene: "thompson-falls", evidence: ["opening-2025", "opening"], allocation: "Thompson Falls",
  origin: { label: "Third-party suppliers", certainty: "documented" },
  destinations: [{ label: "Finished antimony products", certainty: "illustrative" }],
  summary: "Existing purchased-feed operations are documented. The stage sequence below is a general illustration, not the plant's verified equipment flow.",
  stages: [
    { id: "receiving", label: "Receiving", site: "thompson-falls", zones: ["receiving"], certainty: "illustrative", activatedBy: "opening-2025", travel: 0.7, dwell: 0.5, form: "purchased-feed",
      path: { points: [AT.scale, AT.unload] }, note: "Feed arrives by road in bulk bags and is weighed in." },
    { id: "raw-inventory", label: "Raw inventory", site: "thompson-falls", zones: ["raw-yard"], certainty: "illustrative", activatedBy: "opening-2025", travel: 0.8, dwell: 1.2, form: "purchased-feed",
      path: { points: [AT.unload, AT.aisle, AT.bags] }, note: "Held in the bag yard by lot. Bag counts are scenery, not inventory." },
    { id: "preparation", label: "Preparation", site: "thompson-falls", zones: ["preparation"], certainty: "illustrative", activatedBy: "opening-2025", travel: 0.9, dwell: 0.5, form: "purchased-feed",
      path: { points: [AT.bags, AT.back, AT.rampTop, [-63, -29.6], [-69, -28.6], [-72.2, -21], [-70, -13.5], [-60, -11.5], [-52, -13.8], AT.prep] },
      note: "Brought down from the upper yard, blended and sized for charging." },
    { id: "smelting", label: "Smelting / refining", site: "thompson-falls", zones: ["smelting", "refining"], certainty: "illustrative", activatedBy: "opening-2025", travel: 0.7, dwell: 1.3, form: "purchased-feed", dwellForm: "molten",
      path: { points: [AT.prep, AT.prepEast, AT.leanTo, AT.feed, [AT.feed[0], rowFeedZ(-10)], [AT.f4[0], rowFeedZ(-10)], AT.f4] },
      legacyPath: { points: [AT.prep, [-50.8, -9.4], [-49.5, -6.5], AT.legacy] },
      note: "Charged to a furnace. Which vessels ran, and how often, is undisclosed." },
    { id: "casting", label: "Casting / finishing", site: "thompson-falls", zones: ["refining", "casting"], certainty: "illustrative", activatedBy: "opening-2025", travel: 1.2, dwell: 0.6, form: "molten", switchForm: "ingot",
      path: { points: [AT.f4, [AT.f4[0], rowLaunderZ(-10)], [3.2, rowLaunderZ(-10)], [3.2, -5], [5, -5], [11, -6.6], [14.6, -3.4], [19, -4], AT.castEnd], switchAt: 7 },
      legacyPath: { points: [AT.legacy, [-52.4, -3.2], AT.legacyCast], switchAt: 1 },
      note: "Tapped, refined and cast. Product mix is not modeled." },
    { id: "finished", label: "Finished inventory", site: "thompson-falls", zones: ["finished"], certainty: "illustrative", activatedBy: "opening-2025", travel: 0.6, dwell: 1.1, form: "ingot",
      path: { points: [AT.castEnd, [31.5, -4], [33.5, -7], AT.finished] },
      legacyPath: { points: [AT.legacyCast, [-38, 1.8], [-10, 2], [4, 1.9], [26, 1.2], [30, 0.4], [33.5, -3.5], AT.finished] },
      note: "Stock levels are not disclosed; stacks are drawn, not counted." },
    { id: "dispatch", label: "Dispatch", site: "thompson-falls", zones: ["dispatch"], certainty: "illustrative", activatedBy: "opening-2025", travel: 0.8, dwell: 0.6, form: "ingot",
      path: { points: [AT.finished, [37.5, -6], [40, -2.5], [48, 0.5], [51, 6], [48, 14.5], AT.dispatch] }, note: "Down to the lower yard and loaded out. Not a documented DLA delivery." },
  ],
};

const bolivia: ProcessRoute = {
  id: "bolivia", title: "Bolivian antimony flake", material: "Metallic antimony flake (~99% purity per the company) · not ore", color: "#9fc3d6",
  scene: "thompson-falls", evidence: ["commissioning-start", "bolivia-on-water", "bolivia-arrival"], allocation: "Thompson Falls",
  origin: { label: "Partner's hydromet plant, Bolivia", certainty: "documented" },
  destinations: [{ label: "Finished product · form undisclosed", certainty: "unknown" }],
  summary: "Flake landed at Thompson Falls during Q3 (day undisclosed). The company says it will improve its gas-fired furnaces; the resulting product is not specified.",
  stages: [
    { id: "receiving", label: "Receiving", site: "thompson-falls", zones: ["receiving"], certainty: "documented", activatedBy: "bolivia-arrival", travel: 0.7, dwell: 0.5, form: "metal-flake",
      path: { points: [AT.scale, AT.unload] }, note: "Landed at the Thompson Falls smelter(s) during Q3. No date or tonnage." },
    { id: "flake-storage", label: "Flake storage", site: "thompson-falls", zones: ["flake-store"], certainty: "illustrative", activatedBy: "bolivia-arrival", travel: 1.1, dwell: 1.1, form: "metal-flake",
      path: { points: [AT.unload, upper(-6, 3.8), upper(14, 4), [-22, -38], [-16.5, -40.6], [-10.5, -41.2], store(-8.5, 1.5), AT.flake] },
      note: "Up to the store yard, kept apart from ore feed. Storage arrangement is not described." },
    { id: "furnace", label: "Gas-fired furnace", site: "thompson-falls", zones: ["smelting"], certainty: "stated", activatedBy: "bolivia-arrival", travel: 1, dwell: 1.2, form: "metal-flake", dwellForm: "molten",
      path: { points: [AT.flake, store(8.5, 4.6), [16, -35.8], [28, -33], [36, -27], [35, -20], [28, -17.5], [24, -21.2], [8, -21.2], [4, -20.1], [AT.f1[0], -20.1], AT.f1] },
      note: "\"Will significantly improve the efficiency of our gas-fired furnaces.\" Metal needs no ore preparation." },
    { id: "conversion", label: "Final conversion", site: "thompson-falls", zones: ["refining"], certainty: "unknown", activatedBy: "bolivia-arrival", travel: 1, dwell: 0.7, form: "molten", switchForm: "product-undisclosed",
      path: { points: [AT.f1, [AT.f1[0], rowLaunderZ(-16.5)], [3.2, rowLaunderZ(-16.5)], [3.2, -9.4], [6, -9.4], AT.refiningNorth], switchAt: 4 },
      note: "Product form undisclosed. The August deck says \"ready for immediate ATO production\" without defining ATO." },
    { id: "finished", label: "Finished product", site: "thompson-falls", zones: ["finished"], certainty: "unknown", activatedBy: "bolivia-arrival", travel: 0.6, dwell: 1, form: "product-undisclosed",
      path: { points: [AT.refiningNorth, [18, -9.8], [26, -11.2], [31, -12], AT.finishedNorth] }, note: "Drawn as neutral wrapped stock: ingot or oxide is not stated." },
  ],
};

const stibnite: ProcessRoute = {
  id: "stibnite", title: "Stibnite Hill → Radersburg", material: "Stibnite ore, ~10% Sb average per the company · concentrate is a separate product", color: "#c58fd0",
  scene: "off-site", evidence: ["radersburg-acquired", "radersburg-wet", "radersburg-operating", "stibnite-haul", "stibnite-processing"], allocation: null,
  origin: { label: "Stibnite Hill mine, Montana", certainty: "documented" },
  destinations: [{ label: "Thompson Falls smelter", certainty: "unknown" }, { label: "Madero smelter, Mexico", certainty: "unknown" }],
  summary: "Ore is hauled to the Radersburg flotation mill, a separate site. The ≈576-ton haul is ore, not concentrate or antimony; no concentrate output or split between smelters is disclosed.",
  stages: [
    { id: "mine", label: "Stibnite Hill ore", site: "stibnite-hill", zones: [], certainty: "documented", activatedBy: "stibnite-restart", travel: 0.5, dwell: 0.6, form: "stibnite-ore",
      path: { points: [[40, 142], [86, 130]] }, note: "2026 mining restarted April 2 following the winter shutdown." },
    { id: "haul", label: "Haul to Radersburg", site: "radersburg", zones: [], certainty: "documented", activatedBy: "radersburg-operating", travel: 1.4, dwell: 0.2, form: "stibnite-ore",
      path: { points: [[86, 130], [120, 130], [255, 130]] }, note: "42 truckloads, ≈576 tons of ore by August 25. Unit not specified." },
    { id: "stockpile", label: "Mill stockpile", site: "radersburg", zones: [], certainty: "documented", activatedBy: "radersburg-operating", travel: 0.4, dwell: 1, form: "stibnite-ore",
      path: { points: [[255, 130], [300, 134]] }, note: "September 30: \"in excess of 400,000 pounds of antimony\" in stockpile; basis not stated." },
    { id: "flotation", label: "Flotation", site: "radersburg", zones: [], certainty: "documented", activatedBy: "radersburg-operating", travel: 0.9, dwell: 1, form: "stibnite-ore", dwellForm: "concentrate",
      path: { points: [[300, 134], [345, 130], [425, 130]] }, note: "Daily mill feed reported on the August call. Recovery is undisclosed." },
    { id: "concentrate", label: "Concentrate", site: "radersburg", zones: [], certainty: "unknown", activatedBy: "radersburg-operating", travel: 0.6, dwell: 0.6, form: "concentrate",
      path: { points: [[425, 130], [492, 130]] }, note: "The process makes concentrate; no output tonnage or grade from this ore is disclosed." },
    { id: "destination", label: "Smelter: TF or Madero", site: "destination", zones: ["receiving"], certainty: "unknown", activatedBy: "stibnite-haul", travel: 0.6, dwell: 1.4, form: "concentrate",
      path: { points: [[492, 130], [566, 130]] }, note: "Thompson Falls or Madero, Mexico. Allocation undisclosed, so material stops at the fork." },
  ],
};

export const ROUTES: Readonly<Record<RouteId, ProcessRoute>> = { purchased, bolivia, stibnite };

export type StageState = "active" | "pending" | "not-yet";
