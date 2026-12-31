import { ATLAS_ADDITIONAL_SITES,ATLAS_RESEARCH_OPERATORS,ATLAS_RETIRED_SITE_IDS,ATLAS_SITE_CORRECTIONS } from "./research/atlasResearch";
import { ATLAS_GLOBAL_OPERATORS,ATLAS_GLOBAL_PROJECTS } from "./research/strategy/atlasGlobalResearch";
import { ATLAS_INVENTORY_SITES,withInventoryRecords } from "./inventory/atlasInventory";
import {
ATLAS_STRATEGIC_LINKS,
ATLAS_STRATEGIC_OPERATORS,
ATLAS_STRATEGIC_OPERATOR_PATCHES,
ATLAS_STRATEGIC_SITES,
withStrategicResearch,
} from "./research/strategy/atlasStrategicResearch";
import { withPresentationResearch } from "./research/feeds/atlasPresentationResearch";
import {
ATLAS_UPDATE_LINKS,
ATLAS_UPDATE_OPERATORS,
ATLAS_UPDATE_OPERATOR_PATCHES,
ATLAS_UPDATE_SITES,
withLinkUpdate,
withUpdateResearch,
} from "./research/feeds/updates/atlasUpdateResearch";
import { withFeedLinkResearch,withFeedResearch } from "./research/feeds/atlasFeedResearch";
import type { AtlasRegionId,AtlasSiteKind,AtlasRegion,AtlasOperator,AtlasSite,AtlasLink } from "./inventory/atlasTypes";
import { ATLAS_ORIGINAL_SITES } from "./regions/original/atlasOriginalSites";
import { ATLAS_SOURCES } from "./research/atlasSources";

export { ATLAS_COUNTRY_LABEL } from "./regions/international/atlasCountries";
export {
  type LonLat, type AtlasRegionId, type AtlasSiteKind, type AtlasSource, type AtlasRegion, type AtlasOperator, type AtlasSite, type AtlasLink,
} from "./inventory/atlasTypes";

// ─── Regions ────────────────────────────────────────────────────────────────

/** Tab order: the Thompson Falls hub first, then its feed regions, then peers abroad. */
export const ATLAS_REGIONS: readonly AtlasRegion[] = [
  // The tab's frame, not a site filter (membership is each site's `region`):
  // western North America from the BC coast to the Plains and down into
  // northern Mexico, so the Montana/Idaho hub reads with Madero and its feed
  // lines in view instead of filling the map (widened 2026-10-08).
  { id: "western-us", label: "West US", bounds: [[-134, 24], [-96, 57]] },
  { id: "alaska", label: "Alaska", bounds: [[-180, 51], [-130, 72]] },
  { id: "canada", label: "Canada", bounds: [[-140, 42], [-50, 62]] },
  { id: "australia", label: "Australia", bounds: [[110, -45], [155, -10]] },
];

// ─── Operators ──────────────────────────────────────────────────────────────

export const ATLAS_OPERATORS: readonly AtlasOperator[] = [
  { id: "uamy", name: "United States Antimony Corp.", ticker: "UAMY", listing: "UAMY", home: true },
  // Western US map
  { id: "usas", name: "Americas Gold & Silver", ticker: "USAS", listing: "USAS", marketCap: { value: "$1.215B", asOf: "2025-11-30" } },
  { id: "ppta", name: "Perpetua Resources", ticker: "PPTA", listing: "PPTA", marketCap: { value: "$3.137B", asOf: "2025-11-30" } },
  // The unsupported legacy Atlantic Canada NevGold pin is retired below.
  { id: "nau", name: "NevGold", ticker: "NAU", listing: "NAU", marketCap: { value: "$97M", asOf: "2025-11-30" } },
  // Keep the stable operator id across Trigg's change of name and listings.
  { id: "tmg", name: "American Tungsten & Antimony (formerly Trigg Minerals)", ticker: "AT4.AX", listing: "AT4.AX, ATALF · formerly TMG.AX, TMGLF" },
  { id: "rmx", name: "Red Mountain Mining", ticker: "RMX.AX", listing: "RMX.AX", marketCap: { value: "$27.7M", asOf: "2025-11-30" } },
  { id: "rml", name: "Resolution Minerals", ticker: "RML.AX", listing: "RML.AX", marketCap: { value: "$127.4M", asOf: "2025-11-30" } },
  // Alaska map
  { id: "fxg", name: "Felix Gold", ticker: "FXG.AX", listing: "FXG.AX, FLXGF" },
  { id: "nva", name: "Nova Minerals", ticker: "NVA", listing: "NVA (NASDAQ, ASX)" },
  { id: "aga", name: "Silver47 Exploration", ticker: "AGA.V", listing: "AGA.V, AAGAF (OTCQB)" },
  // Australia map
  { id: "lrv", name: "Larvotto Resources Limited", ticker: "LRV.AX", listing: "LRV.AX", marketCap: { value: "~$574m", asOf: "2025-11-23" } },
  { id: "eqr", name: "EQ Resources", ticker: "EQR.AX", listing: "EQR.AX", marketCap: { value: "~$168m", asOf: "2025-11-23" } },
  // Canada map — the source named these companies without a listing.
  { id: "maxus", name: "Maxus Mining", ticker: "MAXM", listing: "MAXM (CSE), MXMGF (OTCQB)" },
  { id: "antimony-resources", name: "Antimony Resources" },
  { id: "churchill", name: "Churchill Resources" },
  { id: "new-age-metals", name: "New Age Metals" },
  ...ATLAS_RESEARCH_OPERATORS,
  ...ATLAS_GLOBAL_OPERATORS,
  ...ATLAS_STRATEGIC_OPERATORS,
  ...ATLAS_UPDATE_OPERATORS,
].map(operator => ({ ...operator, ...ATLAS_STRATEGIC_OPERATOR_PATCHES[operator.id], ...ATLAS_UPDATE_OPERATOR_PATCHES[operator.id] }));

const curatedSites: AtlasSite[] = [];
for (const site of [...ATLAS_ORIGINAL_SITES, ...ATLAS_ADDITIONAL_SITES]) {
  if (!ATLAS_RETIRED_SITE_IDS.includes(site.id)) curatedSites.push({ ...site, ...ATLAS_SITE_CORRECTIONS[site.id] });
}
export const ATLAS_CURATED_SITES: readonly AtlasSite[] = curatedSites;

export const ATLAS_SITES: readonly AtlasSite[] = [
  ...[...ATLAS_CURATED_SITES, ...ATLAS_GLOBAL_PROJECTS, ...ATLAS_STRATEGIC_SITES, ...ATLAS_UPDATE_SITES]
    .map(site => withFeedResearch(withInventoryRecords(withPresentationResearch(withUpdateResearch(withStrategicResearch(site)))))),
  ...ATLAS_INVENTORY_SITES,
].map(site => ({ ...site, name: site.name.replace(/\u2014/g, "·"), short: site.short?.replace(/\u2014/g, "·"), note: site.note?.replace(/\u2014/g, "·"), detail: site.detail?.replace(/\u2014/g, "·"), status: site.status?.replace(/\u2014/g, "·") }));

// ─── Links ──────────────────────────────────────────────────────────────────

/** Current disclosed routes plus dated historic / proposed legacy relationships. */
const ALASKA_CLAIMS_FEED =
  "UAMY's Alaska claims are targeted as a potential North American feed source for the smelter.";

export const ATLAS_LINKS: readonly AtlasLink[] = ([
  ...ATLAS_STRATEGIC_LINKS.map(withLinkUpdate),
  ...ATLAS_UPDATE_LINKS,
  {
    from: "madero",
    to: "thompson-falls",
    kind: "feed",
    basis: "Shipped 42,500 lb ATO to Thompson Falls (benchmark).",
    source: "world",
    status: "historic",
  },
  {
    from: "stibnite-creek",
    to: "thompson-falls",
    kind: "feed",
    basis: "Destination: Thompson Falls smelter.",
    source: "alaska",
    status: "planned",
  },
  { from: "ester-dome", to: "thompson-falls", kind: "feed", basis: ALASKA_CLAIMS_FEED, source: "world", status: "planned" },
  { from: "maclaren-river", to: "thompson-falls", kind: "feed", basis: ALASKA_CLAIMS_FEED, source: "world", status: "planned" },
] satisfies AtlasLink[]).map(withFeedLinkResearch);

/*
 * Not carried over — placeholders the dp.gg pages pinned where they had no
 * real location, each superseded by a sited entry above:
 *   - world index "Alaska Claims" at Anchorage (~35k acres) → Ester Dome, Tok,
 *     Maclaren River (the Alaska map: ~120 claims, ~25k acres total).
 *   - Canada map USAC branch pins at Anchorage, Mexico City and central Idaho
 *     → the Alaska claims, Madero, Bear River Zeolite.
 *   - Canada map New Age Metals pin at Anchorage.
 *   - uamy-sites.geojson drafts: BRZ as "Burns, ID" and Fostung in the Yukon
 *     → the world index's Preston and Sudbury positions.
 */

// ─── Lookups ────────────────────────────────────────────────────────────────

export const ATLAS_SITE_BY_ID: ReadonlyMap<string, AtlasSite> = new Map(ATLAS_SITES.map((s) => [s.id, s]));
export const ATLAS_OPERATOR_BY_ID: ReadonlyMap<string, AtlasOperator> = new Map(ATLAS_OPERATORS.map((o) => [o.id, o]));
export const ATLAS_REGION_BY_ID: ReadonlyMap<AtlasRegionId, AtlasRegion> = new Map(ATLAS_REGIONS.map((r) => [r.id, r]));

export const ATLAS_KIND_LABEL: Record<AtlasSiteKind, string> = {
  hq: "HQ",
  smelter: "Smelter",
  mine: "Mine",
  project: "Project",
  processing: "Processing",
  occurrence: "Occurrence",
};

/** Legend and filter order. */
export const ATLAS_KINDS: readonly AtlasSiteKind[] = ["hq", "smelter", "mine", "project", "processing", "occurrence"];

export function operatorOf(site: AtlasSite): AtlasOperator {
  const operator = ATLAS_OPERATOR_BY_ID.get(site.operator);
  if (!operator) throw new Error(`Atlas site ${site.id} names unknown operator ${site.operator}`);
  return operator;
}

export function isHomeSite(site: AtlasSite): boolean {
  return ATLAS_OPERATOR_BY_ID.get(site.operator)?.home === true;
}

export function isDormantSite(site: AtlasSite): boolean {
  return site.activity === "dormant";
}

/** Ported from the old pages rather than reconciled since. */
export function isLegacySite(site: AtlasSite): boolean {
  return site.sources.every((id) => ATLAS_SOURCES[id]?.legacy !== false);
}

/** "Ester Dome" on the map, the full name in the inspector. */
export function siteLabel(site: AtlasSite): string {
  return site.short ?? site.name;
}

export { ATLAS_SOURCES } from "./research/atlasSources";
