import type { AtlasAntimonyFacts } from "./antimony/atlasAntimony";
import type { AtlasCountry } from "../regions/international/atlasCountries";
import type {
  AtlasCapacity,
  AtlasFeedChemistry,
  AtlasLayer,
  AtlasOperatingState,
  AtlasProcessRole,
  AtlasSourcedNote,
  AtlasStrategicTier,
} from "../research/strategy/atlasStrategyTypes";

export type LonLat = readonly [lon: number, lat: number];

/** A region is a camera frame plus a grouping — one per dp.gg regional map. */
export type AtlasRegionId = "western-us" | "alaska" | "canada" | "australia";

/**
 * What a site is, which decides its glyph. The dp.gg pages drew the same five
 * shapes: HQ ring, smelter square, mine diamond, prospect triangle, processing
 * hexagon. `project` covers every exploration or development property,
 * whatever stage its `status` names. `occurrence` identifies geological evidence
 * that has not been established as a mine or a development project.
 */
export type AtlasSiteKind = "hq" | "smelter" | "mine" | "project" | "processing" | "occurrence";
export type AtlasActivity = "active" | "dormant";

export interface AtlasSource {
  title: string;
  /** Where the fact was captured — a file in the dp.gg repo, or a research ref. */
  ref: string;
  /** The day the source's figures were written (YYYY-MM-DD). */
  captured: string;
  /** Latest research check; never replaces a dated source/measurement period. */
  checked?: string;
  /** Ported from the old research pages rather than reconciled against current filings. */
  legacy: boolean;
}

export interface AtlasRegion {
  id: AtlasRegionId;
  label: string;
  /** [[west, south], [east, north]] — the frame the dp.gg regional map opened on. */
  bounds: readonly [LonLat, LonLat];
}

export interface AtlasOperator {
  id: string;
  name: string;
  /** Primary listing, when the source gave one. */
  ticker?: string;
  /** Every listing the source displayed, e.g. "TMG.AX, TMGLF". */
  listing?: string;
  /** The Atlas's subject. Its sites draw in the brand red. */
  home?: boolean;
  /** A snapshot, never a live figure: the value and the day it was captured. */
  marketCap?: { value: string; asOf: string };
  employees?: string;
  supplyContext?: AtlasSourcedNote;
}

export interface AtlasMetric {
  label: string;
  value: string;
}

export interface AtlasSite {
  id: string;
  name: string;
  /** Map label when `name` is long. */
  short?: string;
  operator: string;
  /** How the source named the holder when it differs from the operator's name. */
  operatorLabel?: string;
  kind: AtlasSiteKind;
  commodities: readonly string[];
  status?: string;
  activity?: AtlasActivity;
  region?: AtlasRegionId;
  country: AtlasCountry;
  /** State or province. */
  admin?: string;
  /** District or town, in the source's words. */
  locality?: string;
  at: LonLat;
  /** A property/locality estimate rather than precisely reported source coordinates. */
  locationPrecision?: "approximate";
  /** The grade chip exactly as the source printed it. The note says what it measures. */
  grade?: string;
  /** Short qualifiers the source pinned to the site: DoD programmes, offtake status, stage. */
  tags?: readonly string[];
  /** ★ in the source: historic antimony or tungsten production. */
  historic?: boolean;
  /** ✓ in the source: a resource reported under NI 43-101 or JORC. */
  compliance?: "NI 43-101" | "JORC";
  metrics?: readonly AtlasMetric[];
  /** The concise research note. */
  note: string;
  /** The longer note, when the source had one that says more than `note`. */
  detail?: string;
  sources: readonly string[];
  antimony?: AtlasAntimonyFacts;
  defaultLayer?: AtlasLayer;
  strategicTier?: AtlasStrategicTier;
  operatingState?: AtlasOperatingState;
  processRole?: AtlasProcessRole;
  capacity?: AtlasCapacity;
  additionalCapacities?: readonly AtlasCapacity[];
  products?: readonly string[];
  feedChemistry?: AtlasFeedChemistry;
  locationNote?: string;
  /** Archival source identity; never implies that USGS is the mine's operator. */
  inventory?: { recordIds: readonly string[]; source: string; importance: string; updated?: string };
}

/**
 * A stated flow between two sites. Only `feed` exists so far: material, or
 * material the source says is targeted, moving to a smelter.
 */
export interface AtlasLink {
  from: string;
  to: string;
  kind: "feed";
  /** The source's own statement that the flow exists. */
  basis: string;
  source: string;
  feedForm?: AtlasFeedChemistry["material"];
  status?: "active" | "planned" | "historic";
  volume?: { value: number; unit: string; basis: "feed" | "output"; asOf: string };
  asOf?: string;
  chemistry?: AtlasFeedChemistry;
}
