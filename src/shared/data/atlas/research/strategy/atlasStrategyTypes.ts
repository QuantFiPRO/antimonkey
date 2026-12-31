export type AtlasStrategicTier = "system-critical" | "major" | "regional" | "minor" | "archive";
export type AtlasLayer = "strategic" | "archive" | "adjacent";
export type AtlasOperatingState = "operating" | "ramp-up" | "construction" | "planned" | "dormant" | "unverified" | "exploration";
export type AtlasProcessRole = "concentrator" | "flotation" | "hydromet" | "smelter" | "refinery" | "recycler" | "chemical" | "integrated" | "logistics";

export interface AtlasCapacity {
  value: number;
  maximum?: number;
  /** `source-tons-month`: the source's "tons per month" with neither the ton nor the material (feed or product) stated. */
  unit: "t-sb-metal-y" | "t-sb-metal-intermediate-y" | "t-sb-content-y" | "t-ato-y" | "t-antimony-products-y" | "t-concentrate-y" | "t-ore-y" | "source-tons-products-month" | "source-tons-month" | "source-tons-ore-day";
  status: "actual" | "nameplate" | "target" | "potential";
  product: string;
  asOf: string;
  source: string;
  note?: string;
  scope?: "facility" | "operator" | "additional";
}

export interface AtlasContaminant {
  level: "low" | "elevated" | "high" | "unknown";
  /**
   * What `value` is. `feed-assay`: measured in this material. `geological-context`:
   * measured nearby (district samples, drill intervals), not in the feed. No value
   * means nothing was measured, which is never read as low.
   */
  measurement?: "feed-assay" | "geological-context";
  value?: string;
  source?: string;
}

/**
 * A processor's own stated feed requirement, kept apart from any deposit's
 * grade: a company process specification is not an industry threshold, an
 * assay of a supplier, or a reason to reject material bound for another route.
 */
export interface AtlasFeedSpec {
  /** As stated, e.g. ">10% Sb · <0.2% Pb, As, S". */
  text: string;
  /** What the figures measure and where in the route they apply. */
  basis: string;
  statedBy: string;
  source: string;
  asOf: string;
  note?: string;
}

export interface AtlasFeedChemistry {
  material?: "ore" | "concentrate" | "metal-flake" | "tetrahedrite" | "stibnite" | "secondary";
  arsenic?: AtlasContaminant;
  lead?: AtlasContaminant;
  iron?: AtlasContaminant;
  compatibility?: "direct-smelter" | "preconcentration-required" | "hydromet-preferred" | "known-problematic" | "unknown";
  compatibilityFor?: readonly string[];
  complexFeedCapable?: boolean;
  statedSpecs?: readonly AtlasFeedSpec[];
  note?: string;
  source?: string;
  asOf?: string;
}

export interface AtlasSourcedNote { text: string; source: string; asOf: string }
