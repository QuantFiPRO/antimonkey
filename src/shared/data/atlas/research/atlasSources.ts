import { ATLAS_RESEARCH_SOURCES } from "./atlasResearch";
import { ATLAS_GLOBAL_SOURCES } from "./strategy/atlasGlobalResearch";
import { ATLAS_STRATEGIC_SOURCES } from "./strategy/atlasStrategicResearch";
import { ATLAS_PRESENTATION_SOURCES } from "./feeds/atlasPresentationResearch";
import { ATLAS_UPDATE_SOURCES } from "./feeds/updates/atlasUpdateResearch";
import { ATLAS_FEED_SOURCES } from "./feeds/atlasFeedResearch";
import type { AtlasSource } from "../inventory/atlasTypes";

// ─── Sources ────────────────────────────────────────────────────────────────

export const ATLAS_SOURCES: Record<string, AtlasSource> = {
  ...ATLAS_PRESENTATION_SOURCES,
  ...ATLAS_GLOBAL_SOURCES,
  ...ATLAS_RESEARCH_SOURCES,
  world: {
    title: "UAMY world index",
    ref: "dp.gg/pages/uamy/index.html",
    captured: "2025-11-25",
    legacy: true,
  },
  canada: {
    title: "Canada antimony map",
    ref: "dp.gg/pages/uamy/regions/canada.html",
    captured: "2025-11-17",
    legacy: true,
  },
  australia: {
    title: "Australia antimony map",
    ref: "dp.gg/pages/uamy/regions/australia.html",
    captured: "2025-11-23",
    legacy: true,
  },
  "western-us": {
    title: "Western US antimony map",
    ref: "dp.gg/pages/uamy/regions/western-us.html",
    captured: "2025-11-30",
    legacy: true,
  },
  alaska: {
    title: "Alaska antimony map",
    ref: "dp.gg/pages/uamy/regions/alaska.html",
    captured: "2025-12-30",
    legacy: true,
  },
  "sites-draft": {
    title: "UAMY sites draft",
    ref: "dp.gg/assets/uamy-sites-info.json",
    captured: "2025-11-09",
    legacy: true,
  },
  // ── Current research (not from the old pages) ──
  "usas-jv-release": {
    title: "Americas Gold and Silver JV release, Feb 10, 2026",
    ref: "https://www.newsfilecorp.com/release/283399/Americas-Gold-and-Silver-Signs-Joint-Venture-Agreement-with-US-Antimony-to-Construct-Antimony-Processing-Facility-in-Idahos-Silver-Valley-Unlocking-Value-from-Its-Antimony-Production-and-Strengthening-U.S.-Critical-Mineral-Security",
    captured: "2026-09-18",
    legacy: false,
  },
  "uamy-jv-release": {
    title: "US Antimony JV release (8-K Ex. 99.1), Feb 10, 2026",
    ref: "https://www.sec.gov/Archives/edgar/data/101538/000110465926012702/tm265766d1_ex99-1.htm",
    captured: "2026-09-18",
    legacy: false,
  },
  "uamy-10q-2026q2": {
    title: "US Antimony 10-Q, quarter ended Jun 30, 2026",
    ref: "https://www.sec.gov/Archives/edgar/data/101538/000110465926094035/uamy-20260630x10q.htm",
    captured: "2026-09-18",
    legacy: false,
  },
  "uamy-10k-2025": {
    title: "US Antimony 2025 10-K",
    ref: "https://www.sec.gov/Archives/edgar/data/101538/000110465926032049/uamy-20251231x10k.htm",
    captured: "2026-09-20",
    legacy: false,
  },
  "uamy-radersburg-release": {
    title: "Radersburg acquisition 8-K exhibit",
    ref: "https://www.sec.gov/Archives/edgar/data/101538/000110465926004822/tm263602d1_ex99-1.htm",
    captured: "2026-09-20",
    legacy: false,
  },
  "uamy-operations": {
    title: "US Antimony operations",
    ref: "https://usantimony.com/operations/",
    captured: "2026-09-20",
    legacy: false,
  },
  "uamy-q1-2026-call": {
    title: "US Antimony Q1 2026 call transcript",
    ref: "https://www.sec.gov/Archives/edgar/data/101538/000110465926062742/tm2614820d1_ex99-1.htm",
    captured: "2026-09-20",
    legacy: false,
  },
  ...ATLAS_STRATEGIC_SOURCES,
  ...ATLAS_UPDATE_SOURCES,
  ...ATLAS_FEED_SOURCES,
};
