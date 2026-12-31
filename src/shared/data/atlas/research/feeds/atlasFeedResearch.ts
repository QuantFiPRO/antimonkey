/**
 * October 11, 2026 pass, applied on top of the October 5 and October 10
 * passes: a classification audit of the default (strategic) layer and a feed
 * compatibility review. Recorded in docs/research/atlas-audit-2026-10-11.json.
 *
 * Two default nodes whose own records say they are not antimony projects move
 * to the optional adjacent layer; nothing is deleted. UAMY's stated feed
 * specification is attached to UAMY's own conventional facilities as a
 * company process specification, never as an industry threshold and never
 * applied to any deposit. Link classifications change only where the route
 * itself is disclosed. Static/public-safe.
 */
import type { AtlasLink, AtlasSite, AtlasSource } from "../../atlas";
import type { AtlasContaminant, AtlasFeedChemistry, AtlasFeedSpec } from "../strategy/atlasStrategyTypes";

export const FEED_CHECKED = "2026-10-11";

export const ATLAS_FEED_SOURCES: Record<string, AtlasSource> = {
  "uamy-lytham-industrials-2026": {
    title: "Lytham Partners 2026 Industrials & Basic Materials Summit · UAMY fireside chat (Jonathan Miller), Apr 1, 2026 · machine transcript (Quartr via StockAnalysis)",
    ref: "https://stockanalysis.com/stocks/uamy/transcripts/617644-lytham-partners-2026-industrials-basic-materials-summit/",
    captured: "2026-04-01", checked: FEED_CHECKED, legacy: false,
  },
};

/** Nothing measured: the readout says so rather than implying low. */
const NOT_MEASURED: AtlasContaminant = { level: "unknown" };

/** UAMY's conventional mine → flotation → smelter route, as the August 12 deck states it. */
const UAMY_CONVENTIONAL_SPEC: AtlasFeedSpec = {
  text: ">10% Sb · <0.2% Pb, As, S",
  basis: "Raw antimony ore entering UAMY's traditional three-stage route (mining, flotation, smelting); elemental Sb, not stibnite content",
  statedBy: "UAMY management",
  source: "uamy-august-slide-6",
  asOf: "2026-08-12",
  note: "UAMY's own process specification, printed with \"limited acceptable feedstock\". Not an industry threshold or an assay of any supplier: ore below it is not worthless and may suit other plants or the planned hydromet route.",
};

/** The same limits as spoken, on their own basis: 10% stibnite is not 10% Sb. */
const UAMY_SPOKEN_SPEC: AtlasFeedSpec = {
  text: "At least 10% stibnite · no more than 0.2% of deleterious elements",
  basis: "Spoken floor for ore UAMY can accept today; lead, arsenic and sulfur named as examples, with no per-element limits",
  statedBy: "Jonathan Miller, UAMY",
  source: "uamy-lytham-industrials-2026",
  asOf: "2026-04-01",
  note: "Stibnite content and elemental Sb grade are different measures (pure stibnite is about 72% Sb); this and the deck's >10% Sb are kept as stated, not reconciled. Machine transcript, not checked against the audio.",
};

const UAMY_HYDROMET_CLAIM: AtlasFeedSpec = {
  text: "Wider range of antimony-bearing material · design claim",
  basis: "Planned hydromet route, said to include most domestic and global material that misses the traditional spec",
  statedBy: "UAMY management",
  source: "uamy-august-slide-6",
  asOf: "2026-08-12",
  note: "Proposed benefit of an unbuilt plant, not demonstrated acceptance of any named feed.",
};

const UAMY_HYDROMET_SPOKEN: AtlasFeedSpec = {
  text: "Material under 10% stibnite · stated intent",
  basis: "Planned hydromet route; said to take subpar material and concentrate it",
  statedBy: "Jonathan Miller, UAMY",
  source: "uamy-lytham-industrials-2026",
  asOf: "2026-04-01",
  note: "Intent for an unbuilt plant, not demonstrated performance.",
};

/** Layer moves: the node's own record says antimony is not its subject. */
export const ATLAS_FEED_LAYER_MOVES: Readonly<Record<string, { defaultLayer: "adjacent"; reason: string }>> = {
  "grant-mine": { defaultLayer: "adjacent", reason: "Gold-primary project; the record states no Sb-specific drilling and only district-level antimony context." },
  "red-mountain": { defaultLayer: "adjacent", reason: "Zinc-silver VMS project; antimony is a trace by-product (peak 0.623% Sb in selected intervals) with no antimony development plan." },
};

const CHEMISTRY_PATCHES: Readonly<Record<string, AtlasFeedChemistry>> = {
  "thompson-falls": { statedSpecs: [UAMY_CONVENTIONAL_SPEC, UAMY_SPOKEN_SPEC] },
  madero: { statedSpecs: [UAMY_CONVENTIONAL_SPEC, UAMY_SPOKEN_SPEC] },
  "radersburg-mill": { material: "ore", statedSpecs: [UAMY_CONVENTIONAL_SPEC, UAMY_SPOKEN_SPEC], source: "uamy-august-slide-6", asOf: "2026-08-12", note: "The slide's flotation stage \"requires specification-compliant ore\". No assays of the ore received are disclosed." },
  "antimony-jv": { statedSpecs: [UAMY_HYDROMET_CLAIM, UAMY_HYDROMET_SPOKEN] },
};

/** Contaminant values that describe geology near a site, not its feed. */
const CONTAMINANT_PATCHES: Readonly<Record<string, Partial<Record<"arsenic" | "lead" | "iron", Pick<AtlasContaminant, "measurement">>>>> = {
  "american-antimony-project": { arsenic: { measurement: "geological-context" } },
};

export function withFeedResearch(site: AtlasSite): AtlasSite {
  const move = ATLAS_FEED_LAYER_MOVES[site.id];
  const chemistry = CHEMISTRY_PATCHES[site.id];
  const contaminants = CONTAMINANT_PATCHES[site.id];
  if (!move && !chemistry && !contaminants) return site;
  let feedChemistry = site.feedChemistry;
  if (chemistry) feedChemistry = { ...feedChemistry, ...chemistry, statedSpecs: [...feedChemistry?.statedSpecs ?? [], ...chemistry.statedSpecs ?? []] };
  if (contaminants && feedChemistry) {
    for (const [element, patch] of Object.entries(contaminants) as ["arsenic" | "lead" | "iron", Pick<AtlasContaminant, "measurement">][]) {
      const current: AtlasContaminant | undefined = feedChemistry[element];
      if (current) feedChemistry = { ...feedChemistry, [element]: { ...current, ...patch } };
    }
  }
  return { ...site, ...(move ? { defaultLayer: move.defaultLayer } : {}), feedChemistry };
}

/** Classifications for disclosed routes; contaminants stay unmeasured unless an assay is published. */
const LINK_CHEMISTRY: Readonly<Record<string, AtlasFeedChemistry>> = {
  "radersburg-mill>thompson-falls": {
    material: "concentrate", compatibility: "direct-smelter", compatibilityFor: ["thompson-falls"],
    arsenic: NOT_MEASURED, lead: NOT_MEASURED, iron: NOT_MEASURED, source: "uamy-august-slide-6", asOf: "2026-08-12",
    note: "Flotation concentrate (the slide prints \"-60% Sb\"; on Apr 1 management said the furnaces need \"about 60%\") is the smelters' stage in UAMY's route. No concentrate assays disclosed.",
  },
  "radersburg-mill>madero": {
    material: "concentrate", compatibility: "direct-smelter", compatibilityFor: ["madero"],
    arsenic: NOT_MEASURED, lead: NOT_MEASURED, iron: NOT_MEASURED, source: "uamy-august-slide-6", asOf: "2026-08-12",
    note: "Same disclosed route as Thompson Falls; volume split not stated. No concentrate assays disclosed.",
  },
  "bolivia-hydromet>thompson-falls": {
    material: "metal-flake", compatibility: "direct-smelter", compatibilityFor: ["thompson-falls"],
    arsenic: NOT_MEASURED, lead: NOT_MEASURED, iron: NOT_MEASURED, source: "uamy-q3-update-2026", asOf: "2026-09-30",
    note: "Flake landed at the smelter without a flotation step; about 99% purity per the company. No impurity assays disclosed.",
  },
  "galena>teck-trail": {
    material: "concentrate", compatibility: "direct-smelter", compatibilityFor: ["teck-trail"],
    lead: NOT_MEASURED, arsenic: NOT_MEASURED, source: "usas-offtake-2025", asOf: "2026-05-14",
    note: "Offtake covers treatment of up to 100% of Galena concentrates at Trail, a polymetallic smelter. Not evidence that this concentrate suits a primary stibnite smelter.",
  },
};

export function withFeedLinkResearch(link: AtlasLink): AtlasLink {
  const chemistry = LINK_CHEMISTRY[`${link.from}>${link.to}`];
  return chemistry && !link.chemistry ? { ...link, chemistry } : link;
}
