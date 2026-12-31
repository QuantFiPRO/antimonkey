// The supply chain as a checked-in layout. Nodes are keyed to uamy_projects ids
// (project_name as the fallback) and two uamy_offtake partners; the headline
// and fact figures are UAMY's own disclosures (investor deck, 8-Ks, DLA awards).

export type StageKey = "feed" | "concentrate" | "smelt" | "deliver";
export type FlowStatus = "live" | "ramping" | "planned";

export const STAGES: readonly { key: StageKey; label: string }[] = [
  { key: "feed", label: "Feed" },
  { key: "concentrate", label: "Concentrate" },
  { key: "smelt", label: "Smelt" },
  { key: "deliver", label: "Deliver" },
];

export interface LineFact {
  label: string;
  value: string;
  date: string;
}

export interface LineNodeSpec {
  id: string;
  stage: StageKey;
  /** Vertical slot inside the schematic, 0 at the top. Fractional slots line a node up with what feeds it. */
  slot: number;
  title: string;
  place: string;
  /** Short capacity or throughput line printed on the node. */
  headline: string;
  /** uamy_projects match: record id first, project_name as the fallback. */
  project?: { id: string; name: string };
  /** uamy_offtake match by Ticker. */
  partnerTicker?: string;
  /** Fixed status for nodes without a project phase (partners, buyers), or where the feed runs while the parent project is still exploring. */
  status?: FlowStatus;
  statusLabel?: string;
  facts?: readonly LineFact[];
  /** Share of a ceiling already ordered, drawn as the node's meter. */
  meter?: { value: number; of: number };
}

export const LINE_NODES: readonly LineNodeSpec[] = [
  { id: "alaska", stage: "feed", slot: 0, title: "Alaska", place: "Nolan Creek, Ester Dome", headline: "27,000+ acres", project: { id: "proj_alaska", name: "Alaska Operations" } },
  { id: "stibnite-hill", stage: "feed", slot: 1, title: "Stibnite Hill", place: "Montana", headline: "~576 t ore hauled, ~10% Sb", project: { id: "proj_mt_mining", name: "Montana Mining" } },
  { id: "trail", stage: "feed", slot: 2, title: "Teck Trail", place: "British Columbia", headline: "Smelter by-product feed", partnerTicker: "TECK.A", status: "live", statusLabel: "Partner" },
  { id: "galena", stage: "feed", slot: 3.4, title: "Galena Complex", place: "Silver Valley, Idaho", headline: "Tetrahedrite concentrate", partnerTicker: "USAS", status: "planned", statusLabel: "Partner" },
  { id: "soyatal", stage: "feed", slot: 4.4, title: "Soyatal", place: "Queretaro, Mexico", headline: "Ore to Madero", project: { id: "1dwd6rt74ri08d0", name: "Mexico Mining Claims" }, status: "live", statusLabel: "Supplying" },
  { id: "chad", stage: "feed", slot: 5.4, title: "Chad", place: "via Cameroon", headline: "~350 t/mo ore", project: { id: "zv97aa7g2fp0lel", name: "Chad Antimony Supply" } },

  { id: "radersburg", stage: "concentrate", slot: 1.1, title: "Radersburg Mill", place: "Montana", headline: "150+ t/day ore feed", project: { id: "proj_radersburg", name: "Radersburg Mill" } },
  { id: "bolivia", stage: "concentrate", slot: 2.5, title: "Bolivia Hydromet", place: "Partner plant, Bolivia", headline: "99% flake, 150 t/mo target", project: { id: "proj_bolivia", name: "Bolivia Hydromet Facility" } },
  { id: "idaho-jv", stage: "concentrate", slot: 3.4, title: "Idaho Hydromet JV", place: "Silver Valley, Idaho", headline: "1,000 t/mo target", project: { id: "proj_idaho_jv", name: "Idaho Hydromet JV (USAS)" } },

  { id: "thompson-falls", stage: "smelt", slot: 1.5, title: "Thompson Falls", place: "Montana", headline: "300+ t/mo, 15 furnaces", project: { id: "proj_mt_smelter", name: "Montana Smelter" } },
  { id: "madero", stage: "smelt", slot: 4.6, title: "Madero", place: "Coahuila, Mexico", headline: "200 t/mo", project: { id: "proj_madero", name: "Madero Smelter" } },

  {
    id: "dla", stage: "deliver", slot: 1, title: "DLA", place: "Defense Logistics Agency", headline: "$57.3M of $245M ordered",
    status: "live", statusLabel: "Buyer",
    meter: { value: 57.3, of: 245 },
    facts: [
      { label: "IDIQ ceiling", value: "$245M", date: "2025-09-23" },
      { label: "Orders received", value: "$57.3M", date: "2026-07-01" },
      { label: "Ingots delivered", value: "~82,000 lb", date: "2026-07-01" },
      { label: "Delivery schedule", value: "~396K lb, ~$12.3M", date: "2026-09-30" },
    ],
  },
  {
    id: "commercial", stage: "deliver", slot: 3.4, title: "Industrial buyers", place: "Oxide and metal", headline: "$106.7M 5-year contract",
    status: "live", statusLabel: "Buyers",
    facts: [
      { label: "Industrial contract", value: "$106.7M over 5 years", date: "2025-11-11" },
      { label: "Extension option", value: "to 10 years", date: "2025-11-11" },
    ],
  },
];

export interface LineRoute {
  id: string;
  label: string;
  path: readonly string[];
}

/** Declared material routes. Edges are the consecutive pairs, deduplicated. */
export const LINE_ROUTES: readonly LineRoute[] = [
  { id: "montana", label: "Montana ore", path: ["stibnite-hill", "radersburg", "thompson-falls", "dla"] },
  { id: "montana-mexico", label: "Montana concentrate to Madero", path: ["radersburg", "madero", "commercial"] },
  { id: "trail", label: "Teck Trail feed", path: ["trail", "thompson-falls", "commercial"] },
  { id: "bolivia", label: "Bolivian flake", path: ["bolivia", "thompson-falls", "dla"] },
  { id: "chad", label: "Chad ore", path: ["chad", "madero", "commercial"] },
  { id: "soyatal", label: "Soyatal ore", path: ["soyatal", "madero"] },
  { id: "alaska", label: "Alaska bulk samples", path: ["alaska", "radersburg", "thompson-falls"] },
  { id: "idaho", label: "Galena concentrate", path: ["galena", "idaho-jv", "commercial"] },
];

/** The non-antimony assets, drawn in their own rail. */
export const BEYOND_SB: readonly { id: string; name: string; metal: string }[] = [
  { id: "proj_brz", name: "Bear River Zeolite", metal: "Zeolite" },
  { id: "proj_fostung", name: "Fostung", metal: "Tungsten" },
  { id: "proj_iron_mask", name: "Iron Mask Cobalt", metal: "Cobalt" },
];

// ---- Feed Radar ---------------------------------------------------------------

export interface RadarSector {
  key: string;
  label: string;
  /** Narrow-panel label. */
  short: string;
  /** Compass bearing from Thompson Falls, degrees clockwise from north. */
  bearing: number;
  match: RegExp;
}

/** First match wins, so the specific districts sit above the country fallbacks. */
export const RADAR_SECTORS: readonly RadarSector[] = [
  { key: "alaska", label: "Alaska", short: "AK", bearing: 318, match: /alaska/i },
  { key: "rockies", label: "Montana and Idaho", short: "MT, ID", bearing: 215, match: /montana|idaho/i },
  { key: "basin", label: "Nevada, Utah, California", short: "NV, UT, CA", bearing: 180, match: /nevada|utah|california|arizona|mojave/i },
  { key: "bc", label: "British Columbia", short: "BC", bearing: 348, match: /british columbia|\bbc\b/i },
  { key: "east-canada", label: "Eastern Canada", short: "E. Canada", bearing: 55, match: /newfoundland|nova scotia|atlantic canada|ontario|canada/i },
  { key: "australia", label: "Australia", short: "AUS", bearing: 262, match: /australia|new south wales|victoria|queensland/i },
  { key: "overseas", label: "Europe and beyond", short: "Europe", bearing: 100, match: /slovakia|europe|africa|singapore|worldwide|asia/i },
];

/** Sector for a row no region or country rule recognizes. */
export const RADAR_FALLBACK_SECTOR = "overseas";

export const RELATIONSHIP_ORDER = [
  "Confirmed Partner",
  "Acquisition Target",
  "Past Partner",
  "Competitor",
  "Potential Partner",
] as const;

export type Relationship = (typeof RELATIONSHIP_ORDER)[number];
