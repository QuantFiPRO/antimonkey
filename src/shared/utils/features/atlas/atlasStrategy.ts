import { isHomeSite, type AtlasSite } from "../../../data/atlas/atlas";
import { antimonyFactsForSite } from "../../../data/atlas/inventory/antimony/atlasAntimony";
import type { AtlasCapacity, AtlasContaminant, AtlasFeedChemistry, AtlasLayer } from "../../../data/atlas/research/strategy/atlasStrategyTypes";

export const DEFAULT_ATLAS_LAYERS = { archive: false, adjacent: false } as const;

export function atlasLayerForSite(site: AtlasSite): AtlasLayer {
  if (site.operator === "archival-inventory") return "archive";
  return site.defaultLayer ?? (!site.commodities.includes("Sb") || site.kind === "hq" || site.processRole === "logistics" ? "adjacent" : "strategic");
}

export function atlasSitesForLayers(sites: readonly AtlasSite[], layers: { archive: boolean; adjacent: boolean }): AtlasSite[] {
  return sites.filter(site => { const layer = atlasLayerForSite(site); return layer === "strategic" || layers[layer]; });
}

export function isAtlasFacility(site: AtlasSite): boolean {
  return site.kind === "smelter" || site.kind === "processing" || site.kind === "hq";
}

/** Every smelter without a comparable disclosed capacity draws at this one size. */
export const SMELTER_DIAMETER = 16;
/** The largest a comparable capacity can draw a smelter: 1.5× the standard. */
export const SMELTER_DIAMETER_MAX = 24;

/**
 * The one capacity a smelter's marker may be sized by: finished antimony metal
 * in t/y, a nameplate figure, for this facility alone. An actual-production
 * figure is a different quantity from nameplate, a target or potential is not
 * installed, an operator total is not this plant, and mixed products, ATO,
 * metal-plus-intermediates or "source tons" are other mass bases — none of
 * them is put on the same scale. Null when the site has no such figure.
 */
export function atlasComparableCapacity(site: AtlasSite): AtlasCapacity | null {
  const capacity = site.capacity;
  if (site.kind !== "smelter" || !capacity) return null;
  if (capacity.unit !== "t-sb-metal-y" || capacity.status !== "nameplate") return null;
  if (capacity.scope === "operator" || capacity.scope === "additional") return null;
  return capacity.value > 0 ? capacity : null;
}

/**
 * Screen diameters, independent of ownership. A smelter is the standard size
 * unless it has a comparable capacity (above), which grows it on a log scale
 * from the standard at 1,000 t/y to at most 1.5× — enough to read as bigger,
 * not enough to bury its neighbours. Nothing is inferred for the rest.
 */
export function atlasMarkerDiameter(site: AtlasSite): number {
  if (atlasLayerForSite(site) === "archive") return 3.5;
  const tier = site.strategicTier ?? "minor";
  if (site.kind === "smelter") {
    const capacity = atlasComparableCapacity(site);
    if (!capacity) return SMELTER_DIAMETER;
    return Math.min(SMELTER_DIAMETER_MAX, Math.max(SMELTER_DIAMETER, SMELTER_DIAMETER + 4 * Math.log10(capacity.value / 1000)));
  }
  if (site.kind === "processing") return tier === "major" || tier === "system-critical" ? 17 : 14;
  if (site.kind === "mine") return site.operatingState === "dormant" || site.activity === "dormant" ? 8 : 12;
  const basis = antimonyFactsForSite(site).amount.basis;
  return ["resource", "reserve"].includes(basis) || site.operatingState === "construction" ? 9 : 6;
}

/**
 * How much a site matters to the page's ordering — the rail's sort and which
 * label wins a contested spot. This is the editorial strategic tier, which is
 * why it is kept apart from the marker size: the size only ever says what a
 * comparable disclosure says.
 */
export function atlasSiteProminence(site: AtlasSite): number {
  if (atlasLayerForSite(site) === "archive") return 0;
  const tier = site.strategicTier ?? "minor";
  const byTier = { "system-critical": 32, major: 26, regional: 20, minor: 18, archive: 0 }[tier];
  if (site.kind === "smelter") return byTier;
  return atlasMarkerDiameter(site);
}

/** What a smelter's size on the map means, for the readout. */
export function atlasMarkerSizeNote(site: AtlasSite): string | null {
  if (site.kind !== "smelter" || atlasLayerForSite(site) === "archive") return null;
  const capacity = atlasComparableCapacity(site);
  return capacity
    ? `Scaled to ${capacity.value.toLocaleString("en-US")} t Sb metal/y nameplate (facility)`
    : "Standard size · no comparable disclosure (facility nameplate, t Sb metal/y)";
}

export function atlasMarkerTone(site: AtlasSite): "home" | "peer" { return isHomeSite(site) ? "home" : "peer"; }
export function atlasIsFuture(site: AtlasSite): boolean { return site.operatingState === "planned" || site.operatingState === "construction"; }
export function atlasReticleRadius(diameter: number): number { return Math.max(13, diameter / 2 + 6); }

const UNITS: Record<AtlasCapacity["unit"], string> = {
  "t-sb-metal-y": "t Sb metal/y", "t-sb-metal-intermediate-y": "t metal + intermediates/y", "t-sb-content-y": "t Sb content/y",
  "t-ato-y": "t ATO/y", "t-antimony-products-y": "t Sb products/y", "t-concentrate-y": "t concentrate/y", "t-ore-y": "t ore/y",
  "source-tons-products-month": "source tons products/month", "source-tons-month": "source tons/month (basis unstated)", "source-tons-ore-day": "source tons ore/day",
};
export function atlasCapacityLabel(capacity: AtlasCapacity): string {
  const value = capacity.maximum ? `${capacity.value.toLocaleString("en-US")}–${capacity.maximum.toLocaleString("en-US")}` : capacity.value.toLocaleString("en-US");
  return `${value} ${UNITS[capacity.unit]} · ${capacity.status}${capacity.scope === "additional" ? " · additional" : capacity.scope === "operator" ? " · operator total" : ""}`;
}

/**
 * One impurity line. A value measured in the material, a value measured only in
 * nearby geology, and no measurement at all read differently; an unmeasured
 * element is never shown as low.
 */
export function atlasContaminantLabel(element: "arsenic" | "lead" | "iron", contaminant: AtlasContaminant): string {
  const name = element[0].toUpperCase() + element.slice(1);
  if (!contaminant.value) return contaminant.level === "unknown" ? `${name}: not measured` : `${name}: ${contaminant.level} · not quantified`;
  if (contaminant.measurement === "geological-context") return `${name}: not measured in feed · nearby geology: ${contaminant.value}`;
  if (contaminant.measurement === "feed-assay") return `${name}: ${contaminant.value} · measured`;
  return `${name}: ${contaminant.level} · ${contaminant.value}`;
}

export function atlasCompatibilityLabel(chemistry?: AtlasFeedChemistry): string {
  const labels = { "direct-smelter": "Direct smelter feed", "preconcentration-required": "Preconcentration required", "hydromet-preferred": "Hydromet preferred", "known-problematic": "Known processing problem", unknown: "Unknown · not established" };
  return labels[chemistry?.compatibility ?? "unknown"];
}
