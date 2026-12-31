import type { AtlasLink,AtlasOperator,AtlasSite,AtlasSource } from "../../../atlas";
import type { AtlasCapacity } from "../../strategy/atlasStrategyTypes";

export const UPDATE_CHECKED = "2026-10-10";
const source = (title: string, ref: string, captured: string): AtlasSource => ({ title, ref, captured, checked: UPDATE_CHECKED, legacy: false });
const cap = (value: number, unit: AtlasCapacity["unit"], status: AtlasCapacity["status"], product: string, sourceId: string, asOf: string, note?: string): AtlasCapacity => ({ value, unit, status, product, source: sourceId, asOf, note });

export const ATLAS_UPDATE_SOURCES: Record<string, AtlasSource> = {
  // ── XTPT / American Antimony ──
  "xtpt-otc-q2-2026": source("Xtra Energy Corp. quarterly report (OTC Disclosure), period ended Jun 30, 2026", "https://www.otcmarkets.com/file/company/financial-report/594401/content", "2026-08-12"),
  "xtpt-technical-2024": source("American Antimony Project NI 43-101 technical report (Nebu Consulting), Jul 8, 2024", "https://www.americanantimony.com/_files/ugd/28d41c_ff61014e5b404201a147b2c054fd040f.pdf", "2024-07-08"),
  "xtpt-mapping-2024": source("American Antimony Project preliminary mapping and sampling report, Sep 12, 2024", "https://www.americanantimony.com/_files/ugd/28d41c_df44d8dcd661428e9a09362023c2c580.pdf", "2024-09-12"),
  "xtpt-drilling-2025": source("American Antimony Phase 1 RC drilling results, Oct 3, 2025", "https://www.americanantimony.com/_files/ugd/248e86_420ed00547574dd7a26ee2c1fa34086a.pdf", "2025-10-03"),
  "xtpt-mta-2025": source("American Antimony Metallurgical Testing Agreement with Silver Opportunity Partners (Sunshine Silver subsidiary), Dec 8, 2025", "https://www.americanantimony.com/post/american-antimony-corp-signs-metallurgical-testing-agreement-with-silver-opportunity-partners-llc", "2025-12-08"),
  "xtpt-metallurgy-2026": source("American Antimony first metallurgical-test results (ALS Kamloops), Mar 9, 2026", "https://www.americanantimony.com/post/american-antimony-reports-first-mta-results-30-3-sb-average-head-grade-produces-63-sb-concentrate", "2026-03-09"),
  "xtpt-small-mine-2026": source("American Antimony initiates Small Mine Permit process, Apr 1, 2026", "https://www.newsfilecorp.com/release/290822/", "2026-04-01"),
  "xtpt-arrance-2026": source("American Antimony: Arrance resource-drilling, bulk-sampling and permitting focus, Oct 7, 2026", "https://www.newsfilecorp.com/release/317830/", "2026-10-07"),
  "xtpt-stibium-creek": source("Xtra Energy Stibium Creek acquisition, Lander County, Jul 21, 2025", "https://www.americanantimony.com/post/xtra-energy-grows-strategic-nevada-footprint-with-1-240-acre-acquisition-in-proven-antimony-corridor", "2025-07-21"),
  "mrds-antimony-king": source("USGS MRDS 10148837: Antimony King and Drakin locality (geography only)", "https://mrdata.usgs.gov/mrds/show-mrds.php?dep_id=10148837", "2026-10-10"),
  "mrds-arrance": source("USGS MRDS 10045383: Arrance Prospect locality (geography only)", "https://mrdata.usgs.gov/mrds/show-mrds.php?dep_id=10045383", "2026-10-10"),
  "mrds-bray-beulah": source("USGS MRDS 10222545: Bray-Beulah Mine locality, patented ground (geography only)", "https://mrdata.usgs.gov/mrds/show-mrds.php?dep_id=10222545", "2026-10-10"),
  // ── ReElement / American Resources ──
  "reelement-tolling-2025": source("American Resources / ReElement antimony stibnite tolling agreement and Noblesville pilot, Feb 27, 2025", "https://www.accessnewswire.com/newsroom/en/metals-and-mining/american-resources-and-reelement-technologies-secure-contract-for-multi-million-do-992710", "2025-02-27"),
  "reelement-tolling-extension-2025": source("American Resources / ReElement antimony refining contract extension, May 28, 2025", "https://www.accessnewswire.com/newsroom/en/metals-and-mining/american-resources-and-reelement-technologies-expand-long-term-antimony-refining-1032501", "2025-05-28"),
  "reelement-marion-2026": source("ReElement Marion Phase 1 update: four lines, >16,000 t/y separated products, Mar 26, 2026", "https://www.accessnewswire.com/newsroom/en/metals-and-mining/reelement-technologies-provides-update-on-marion-rare-earth-and-critical-mineral-1152143", "2026-03-26"),
  "reelement-germanium-2026": source("ReElement Marion progress update: initial germanium line, Jun 22, 2026", "https://www.accessnewswire.com/newsroom/en/metals-and-mining/american-resources-affiliated-holding-reelement-technologies-provides-progress-up-1180074", "2026-06-22"),
  "arec-10k-2025": source("American Resources FY2025 10-K: ~19% retained interest in ReElement; no 2025 revenue", "https://www.sec.gov/Archives/edgar/data/1590715/000147793226003317/arec_10k.htm", "2026-05-20"),
  // ── Felix Gold / Frontier Antimony Refinery ──
  "felix-trench-2025": source("Felix Gold: 3 m true width at 50.26% Sb from continuous trench sampling, Feb 12, 2025", "https://announcements.asx.com.au/asxpdf/20250212/pdf/06ff7jpkfr0qcx.pdf", "2025-02-12"),
  "frontier-established-2026": source("Felix Gold establishes Frontier Antimony Refinery Corp., Jun 11, 2026", "https://announcements.asx.com.au/asxpdf/20260611/pdf/070j96dry1c7lm.pdf", "2026-06-11"),
  "frontier-quarterly-2026-06": source("Felix Gold June 2026 quarterly activities report (design capacity conceptual)", "https://announcements.asx.com.au/asxpdf/20260731/pdf/0728mp97nnqdzp.pdf", "2026-07-31"),
  "frontier-doe-2026": source("Felix Gold: DOE selection for award negotiation, up to US$18M, Aug 19, 2026", "https://announcements.asx.com.au/asxpdf/20260819/pdf/072xb94sk20h7d.pdf", "2026-08-19"),
  "frontier-pilot-2026": source("Felix Gold / Frontier pilot smelting run results, Aug 27, 2026", "https://announcements.asx.com.au/asxpdf/20260827/pdf/0739tvzcdv8jmg.pdf", "2026-08-27"),
  "frontier-deck-2026-08": source("Felix Gold investor presentation: Frontier refinery H1 2028 target, Aug 28, 2026", "https://announcements.asx.com.au/asxpdf/20260828/pdf/073cz3pflfd8v7.pdf", "2026-08-28"),
  // ── Campine ──
  "campine-ato-2025": source("Campine: 50% ATO capacity addition, ~18,000 t/y output potential, Jul 31, 2025", "https://www.campine.com/wp-content/uploads/2025/07/250731duties-eng.pdf", "2025-07-31"),
  "campine-annual-2025": source("Campine 2025 annual report (Dutch): 18,000 t/y ATO capacity; ~15% of Sb supply from own recycling", "https://www.campine.com/wp-content/uploads/2026/04/campine-jaarverslag-2025-a4-nl-esef-final-digi-002.pdf", "2026-03-26"),
  // ── SPMP ──
  "spmp-release-2020": source("SPMP press release: design capacity at full operation, Feb 16, 2020", "https://cdn.prod.website-files.com/5fd330895016c52c47b9c6fe/5fd330895016c57f80b9c817_SPMP%20PR%20Eng%2016%20Feb%202020.pdf", "2020-02-16"),
  "spmp-commerce-2025": source("U.S. Commerce Country Commercial Guide, Oman mining and minerals (SPMP status)", "https://www.trade.gov/country-commercial-guides/oman-mining-and-minerals", "2025-12-18"),
  "spmp-argus-2024": source("Argus: SPMP suspended Oman Antimony Roaster production at the start of 2024", "https://www.argusmedia.com/ja/news-and-insights/latest-market-news/2571158-record-high-eu-antimony-prices-in-uncharted-territory", "2024-05-23"),
  // ── Sunshine Silver ──
  "sunshine-trs-2026": source("Sunshine S-K 1300 technical report summary (SLR), Mar 25, 2026: location and existing plant", "https://www.sec.gov/Archives/edgar/data/2091017/000114036126020608/ny20061035x4_ex96-1.htm", "2026-03-25"),
  "sunshine-prospectus-2026": source("Sunshine IPO prospectus (424B4), Jun 5, 2026: antimony-plant study basis and potential capacity", "https://www.sec.gov/Archives/edgar/data/2091017/000114036126024037/ny20061035x7_424b4.htm", "2026-06-05"),
  // ── UAMY / Americas ──
  "uamy-q2-release-2026": source("US Antimony Q2 2026 results release (8-K Ex. 99.1)", "https://www.sec.gov/Archives/edgar/data/101538/000110465926094130/tm2622899d1_ex99-1.htm", "2026-08-11"),
  "uamy-q3-update-2026": source("US Antimony Q3 2026 update: DoW shipments, Bolivian flake, Radersburg stockpile", "https://www.financialcontent.com/article/accwirecq-2026-9-30-united-states-antimony-corporation-provides-third-quarter-update-on-antimony-shipments-to-the-dow", "2026-09-30"),
  "usas-offtake-2025": source("Americas Gold & Silver: Ocean Partners offtake for Galena concentrates at Teck Trail (6-K Ex. 99.1)", "https://www.sec.gov/Archives/edgar/data/1286973/000147793225004328/usas_ex991.htm", "2025-06-03"),
  "usas-q1-2026": source("Americas Gold & Silver Q1 2026 results: antimony first monetized under the Teck agreement (6-K Ex. 99.1)", "https://www.sec.gov/Archives/edgar/data/0001286973/000106299326002644/exhibit99-1.htm", "2026-05-14"),
  "usas-q2-production-2026": source("Americas Gold & Silver Q2 2026 production (6-K Ex. 99.1)", "https://www.sec.gov/Archives/edgar/data/1286973/000106299326003793/exhibit99-1.htm", "2026-07-23"),
};

export const ATLAS_UPDATE_OPERATORS: readonly AtlasOperator[] = [
  // Releases style the issuer "American Antimony Corporation (OTCID: XTPT), operating as Xtra Energy Corp."; the filed issuer is Xtra Energy Corporation.
  { id: "xtpt", name: "Xtra Energy Corp. (American Antimony)", ticker: "XTPT", listing: "XTPT (OTC Markets)" },
  { id: "reelement", name: "ReElement Technologies (American Resources affiliate)" },
];

export const ATLAS_UPDATE_OPERATOR_PATCHES: Record<string, Partial<AtlasOperator>> = {
  sunshine: { ticker: "SSMR", listing: "SSMR (NYSE)" },
  spmp: { name: "Strategic & Precious Metals Processing (SPMP)" },
};

/** Field replacements for existing nodes. `sources` and `metrics` are appended, never dropped. */
export const ATLAS_UPDATE_PATCHES: Record<string, Partial<AtlasSite>> = {
  "thompson-falls": {
    at: [-115.591828, 47.548077], locationPrecision: undefined,
    locationNote: "GPS coordinates from the 2025 10-K, which places the smelter about 16 miles west of the town of Thompson Falls on Montana Secondary Highway 471. The earlier pin near the town was a legacy map position.",
    capacity: cap(230, "source-tons-month", "nameplate", "New nine-furnace plant · ton basis and feed/product basis not stated", "uamy-q1-2026-call", "2026-05-14", "Management: about 230 tons a month with all nine furnaces running. The legacy plant's ~75 tons/month is never added; the August deck's 300+ tons/month platform claim is not verified output."),
    note: "Expanded nine-furnace antimony smelter. New-plant nameplate about 230 tons/month (ton and material basis unstated); running on all furnaces was a Q3 2026 target, not yet confirmed.",
    detail: "The old ~75 tons/month plant required refurbishment after the new furnaces came online; the two figures are not summed. The Q2 release targeted full operation on all furnaces during Q3 2026; the September 30 update reports Bolivian flake landing at the smelter but no furnace count. UAMY sold 428,425 lb of antimony in Q2 2026, a company-wide sales figure across all sources, not Thompson Falls output.",
    sources: ["uamy-10k-2025", "uamy-q2-release-2026", "uamy-q3-update-2026"],
  },
  madero: {
    at: [-102.188, 25.719], locationPrecision: "approximate",
    locationNote: "Estación Madero, Parras de la Fuente (2025 10-K: about 7 km north of the Paila gas station). OpenStreetMap position for Madero village, not surveyed plant coordinates; the earlier pin near Saltillo was roughly 100 km off.",
    capacity: cap(200, "source-tons-month", "nameplate", "Smelter capacity · ton basis and feed/product basis not stated", "strategy-uamy-deck", "2026-08-12", "August deck: 200 tons/month or 7 tons/day, alternative descriptions rather than additional output. Q1's 225 tons/month describes delivered feed, not output."),
    products: ["Antimony metal ingots", "Low-grade antimony oxide"],
    metrics: [{ label: "Furnaces · 2025 10-K", value: "14 small + 3 large rotary furnaces" }],
    note: "Operating Mexican smelter selling antimony metal ingots or low-grade oxide; stated capacity 200 tons/month (basis unstated). Specialized arsenic and iron removal methods disclosed by management.",
    sources: ["uamy-10k-2025"],
  },
  "stibnite-hill": {
    at: [-115.591828, 47.548077], locationPrecision: "approximate",
    locationNote: "The 2025 10-K gives the property's approximate centre at the coordinates of the immediately adjacent smelter. The earlier pin east of Thompson Falls was a legacy map position.",
    note: "Active mining: the August 25 disclosure describes 42 truckloads, approximately 576 tons (ton basis not stated), at about 10% Sb in the hauled material.",
    detail: "The disclosed hauled-ore batch is not a deposit resource or reserve grade. Reported mining pace was about 42 tons of ore per day. Ore routes through Radersburg flotation before conversion at Thompson Falls or Madero. The September 30 update describes Stibnite Hill material stockpiled at Radersburg as \"in excess of 400,000 pounds of antimony\" (company wording; contained-metal basis not defined).",
    sources: ["uamy-10k-2025", "uamy-q3-update-2026"],
  },
  "radersburg-mill": {
    metrics: [{ label: "Stockpile · Sep 30, 2026", value: "Stibnite Hill material \"in excess of 400,000 pounds of antimony\" · company wording, contained basis undefined" }],
    sources: ["uamy-q3-update-2026"],
  },
  "bolivia-hydromet": {
    operatorLabel: "Undisclosed Bolivian operating partner · UAMY-assisted build",
    locality: undefined,
    locationNote: "Owner-supplied position near Potosí. No UAMY disclosure names the Bolivian city, the partner or facility coordinates; the Q1 call says only that UAMY assisted in building the partner's system.",
    note: "Partner facility commissioned and ramping; its first antimony flake (about 99% purity, per the company) landed at Thompson Falls during Q3 2026.",
    capacity: cap(150, "source-tons-products-month", "target", "Metallic antimony flake", "strategy-uamy-q2-call", "2026-08-11", "Ultimate expected rate (the August deck says metric tons); not actual output."),
    sources: ["uamy-q1-2026-call", "uamy-q3-update-2026"],
  },
  "antimony-jv": {
    status: "Planned hydromet refinery · design phase; 2028 target",
    capacity: cap(1000, "source-tons-products-month", "target", "High-purity antimony (99% in the August deck; 99.9% on the Q1 call)", "uamy-q1-2026-call", "2026-05-14", "Target on completion: 2028 on the Q1 call, while the August roadmap shows 2027 commercial production. Not installed or operating capacity; tons not defined as metric."),
    detail: "51/49 Americas–UAMY joint venture; US Antimony is the operator. Complex-feed capability refers to the proposed design. At Jun 30, 2026 the JV's budgets were still in process; construction is set at 18 months from an agreed budget. Galena's own antimony currently goes to Teck's Trail Operations under an offtake, and would feed the JV only once the plant exists, at market terms. The approximate Galena-area pin is not a surveyed plant footprint.",
  },
  galena: {
    products: ["Silver-copper concentrate with payable antimony"],
    metrics: [
      { label: "Sb produced · Q2 2026", value: "97,213 lb contained in concentrate (92,934 lb sold)" },
      { label: "Sb produced · Q1 2026", value: "≈137,000 lb contained in concentrate" },
    ],
    detail: "Polymetallic silver-copper-lead mine; antimony is a payable by-product in concentrate, not refined metal. Concentrates go to Teck's Trail Operations under the June 2025 Ocean Partners offtake (up to 100% of Galena concentrates), and antimony was monetized for the first time under the Teck agreement in Q1 2026. The planned JV hydromet plant is a separate, unbuilt facility; no dedicated Galena antimony plant is under construction.",
    sources: ["usas-offtake-2025", "usas-q1-2026", "usas-q2-production-2026"],
  },
  "sunshine-antimony": {
    name: "Sunshine Antimony Plant (proposed) · Sunshine Complex", short: "Sunshine (proposed)",
    at: [-116.0694, 47.5017], locationPrecision: "approximate",
    locationNote: "Sunshine Mine coordinates from the S-K 1300 technical report (47°30′06″ N, 116°04′10″ W), about 4.5 miles southeast of Kellogg. Filings place the proposed plant on site at the Sunshine Complex without a plant footprint; the existing silver-copper refinery is about one mile north of the mine.",
    status: "Proposed · under evaluation; feasibility targeted early 2027",
    capacity: cap(15649, "t-antimony-products-y", "potential", "Finished antimony · metal or oxide form not specified", "sunshine-prospectus-2026", "2026-06-05", "\"Potential nameplate annual capacity of up to 34.5 million pounds (15.6 kilotonnes)\"; 15,649 t is that pound figure converted and rounded. Study basis: 100 tons/day of antimony concentrate. Not installed capacity or production."),
    products: ["Finished antimony (proposed; form not specified)"],
    metrics: [
      { label: "Historic antimony plant", value: "Demolished · 48.4M lb finished antimony produced 1953–2001" },
      { label: "Existing silver-copper refinery", value: "Permitted; on care and maintenance · ~10M oz silver/y nameplate, not antimony capacity" },
      { label: "Design basis · 2025 Class 5 study", value: "100 tons/day antimony concentrate · ~$150M capital estimate" },
      { label: "Mine", value: "Not producing · silver production restart targeted for late 2028" },
    ],
    note: "Proposed antimony plant at the idle Sunshine Complex, not operating supply. The historic antimony plant has been demolished; the silver-copper refinery exists on care and maintenance. Up to 34.5M lb/y of finished antimony is a potential, study-stage figure.",
    detail: "Feed would be Sunshine Mine concentrate plus third-party sources. The company says it has maintained all major permits required to develop an antimony refinery on site. The S-K 1300 resource block model holds no antimony data, so no declared antimony resource backs the plant's feed.",
    sources: ["sunshine-trs-2026", "sunshine-prospectus-2026"],
  },
  "campine-beerse": {
    at: [4.8027, 51.3255], locationPrecision: "approximate",
    locationNote: "Geocoded from the plant address, Nijverheidsstraat 2, Beerse (OpenStreetMap building). The earlier pin was about 4.6 km east.",
    capacity: cap(18000, "t-ato-y", "nameplate", "Antimony trioxide (ATO)", "campine-ato-2025", "2025-07-31", "\"Yearly ATO output potential to about 18.000 tons\" after a 50% capacity addition; the 2025 annual report repeats 18,000 t/y. Capacity, not achieved output; no ATO-only tonnage is disclosed."),
    additionalCapacities: [{ ...cap(800, "t-sb-metal-y", "target", "Additional recycled commercial-grade antimony metal", "strategy-campine", "2025-12-18", "Board-approved Dec 17, 2025 (~EUR 7M), expected operational by mid-2027. Campine does not yet sell antimony metal; this metal line is never combined with the ATO capacity."), maximum: 1000, scope: "additional" }],
    products: ["Antimony trioxide", "Recycled antimony metal (planned, mid-2027)"],
    note: "Operating antimony trioxide producer and recycler; stated ATO capacity about 18,000 t/y. A separate 800–1,000 t/y recycled-metal line is approved for mid-2027.",
    detail: "About 15% of Campine's antimony supply came from its own recycling in 2025; the rest is purchased primary metal. Earlier recycling generations converted waste streams directly into ATO. H1 2026 ATO volumes fell 23%. Metal and ATO capacities are different products and are never combined.",
    sources: ["campine-ato-2025", "campine-annual-2025"],
  },
  "sohar-antimony": {
    at: [56.556, 24.465], locationPrecision: "approximate",
    locationNote: "Sohar Freezone industrial-area centroid (OpenStreetMap); SPMP's plant plot is not published. The earlier pin fell about 5 km east of the free zone, and the contact-page map marker is SPMP's office, not the plant.",
    status: "Idle · production suspended early 2024; no restart reported",
    activity: "dormant", operatingState: "dormant", strategicTier: "major",
    capacity: cap(20000, "t-antimony-products-y", "nameplate", "Design capacity · antimony metal and trioxide combined; split not disclosed", "spmp-release-2020", "2020-02-16", "\"Operating at full capacity, SPMP will produce 20,000 tonnes of antimony products (metal and trioxide)\"; a design figure never shown to be achieved, and not finished-metal capacity."),
    note: "SPMP's Sohar roaster targeted full production in 2020; no full-rate operation has been documented. U.S. Commerce (Dec 2025): no commercial operation since early 2022. Argus: production suspended at the start of 2024. No restart reported through Oct 10, 2026.",
    detail: "Design: 20,000 t/y of antimony metal and trioxide combined, plus 50,000 oz/y gold. A December 2023 technical test was reported as successful, and in December 2025 SPMP and its majority shareholder, the Oman Investment Authority, were seeking a foreign investor. The 2024 suspension reason was not disclosed. \"Idle\" rests on these dated reports, not on a company closure notice.",
    sources: ["spmp-release-2020", "spmp-commerce-2025", "spmp-argus-2024"],
  },
  "treasure-creek": {
    status: "Bulk-sample extraction under permit · mine permit pending",
    note: "Felix Gold's Treasure Creek antimony project. Bulk-sample extraction began in June 2026 under a permit running to December 2029; the material is unassayed and no antimony Mineral Resource is declared. Mining is targeted for June 2027, subject to a mine permit.",
    detail: "Felix Gold keeps Treasure Creek. Its refinery subsidiary, Frontier Antimony Refinery Corp., holds the rights to Treasure Creek antimony ore under intra-group supply arrangements and is a separate, unsited node. The August 2026 DOE selection (up to US$18M, still in award negotiation) names the Treasure Creek Antimony Pilot Processing Facility; the company says any funds are intended for Frontier's refinery. Gold-resource tonnes are not substituted for antimony.",
    sources: ["felix-trench-2025", "frontier-established-2026", "frontier-doe-2026", "frontier-deck-2026-08"],
  },
};

export function withUpdateResearch(site: AtlasSite): AtlasSite {
  const patch = ATLAS_UPDATE_PATCHES[site.id];
  if (!patch) return site;
  return {
    ...site, ...patch,
    metrics: patch.metrics ? [...site.metrics ?? [], ...patch.metrics] : site.metrics,
    sources: [...new Set([...site.sources, ...patch.sources ?? []])],
  };
}

/** Disclosed routes added or restated in this pass. */
export const ATLAS_UPDATE_LINKS: readonly AtlasLink[] = [
  { from: "galena", to: "teck-trail", kind: "feed", feedForm: "concentrate", status: "active", asOf: "2026-05-14", basis: "Ocean Partners offtake (June 2025) for treatment of up to 100% of Galena concentrates at Teck's Trail Operations; antimony in that concentrate was monetized for the first time under the Teck agreement in Q1 2026.", source: "usas-offtake-2025" },
];

const LINK_PATCHES: Record<string, Partial<AtlasLink>> = {
  "stibnite-hill>radersburg-mill": {
    volume: { value: 576, unit: "tons (basis not stated)", basis: "feed", asOf: "2026-08-25" },
    basis: "Reported 42-truck hauled-ore batch, approximately 576 tons (ton basis not stated) averaging 10% Sb, routed to Radersburg flotation. Batch grade is not a deposit estimate.",
  },
  "bolivia-hydromet>thompson-falls": {
    asOf: "2026-09-30", source: "uamy-q3-update-2026",
    basis: "First Bolivian antimony flake (about 99% purity, per the company) landed at the Thompson Falls smelter during Q3 2026. Partner identity undisclosed; 150 tons/month remains a ramp target.",
  },
};

export function withLinkUpdate(link: AtlasLink): AtlasLink {
  const patch = LINK_PATCHES[`${link.from}>${link.to}`];
  return patch ? { ...link, ...patch } : link;
}

export { ATLAS_UPDATE_SITES } from "./atlasUpdateSites";
