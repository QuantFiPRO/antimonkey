/** Build-time desktop inputs only. This mapping must never join the public source graph. */
export const financialBookPrivateArtworkPaths = {
  "bell-ringing": "references/other-facilities/page0.jfif",
  "thompson-falls-smelter": "references/other-facilities/page1.jfif",
  "furnace-interior": "references/other-facilities/page2.jfif",
  "stibnite-hill-sign": "references/other-facilities/page3.jfif",
  "bolivia-team": "references/other-facilities/page4.jfif",
  excavation: "references/other-facilities/page5.jfif",
  "operations-team": "references/other-facilities/page6.png",
  "nyse-building": "references/other-facilities/page7.jfif",
  "thompson-falls-dusk": "references/thompson-falls/frontAirialWithWater.png",
  radersburg: "references/financial-book/radersburg.jfif",
};

/** The supplied letter's own letterhead and signature, extracted by extract-letter-layout.py. */
export const financialBookLetterArtworkPaths = {
  letterhead: "references/financial-book/letter-artwork/letterhead.png",
  signature: "references/financial-book/letter-artwork/signature.png",
};

/**
 * Supplied analyst reports by manifest id (src/shared/data/financial-book/company/analystCoverage.ts).
 * Proprietary and recipient-watermarked: only a first-page render reaches the
 * private desktop bundle, and nothing reaches the public build.
 */
export const financialBookAnalystReportPaths = {
  "texas-capital": "references/analysts/Initiating Coverage with Buy Rating and $9.50 PT.pdf",
  "alliance-global-partners": "references/analysts/AllianceGlobalPartnersResearch_2026-0812.pdf",
  "b-riley": "references/analysts/BRileyResearch_2026-0812.pdf",
  "hc-wainwright": "references/analysts/HCWainwrightResearch_2026-0812.pdf",
  "william-blair": "references/analysts/WilliamBlairResearch_2026-0812 (1).pdf",
};

/** First-page renders are cached here (ignored) and refreshed when a PDF is replaced. */
export const financialBookAnalystCoverCache = "references/financial-book/analyst-covers";
/** Downscaled private photographs are cached here (ignored), keyed by source size and time. */
export const financialBookPhotoCache = "references/financial-book/photo-cache";

/** Cover render resolution; part of the cache name so a change re-renders every cover. */
export const financialBookAnalystCoverDpi = 150;
