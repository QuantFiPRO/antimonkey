// The sourced, static half of the Tollbooth page.
//
// USGS figures are transcribed from Mineral Commodity Summaries 2026, Antimony
// (pubs.usgs.gov/periodicals/mcs2026/mcs2026-antimony.pdf, February 2026), in
// metric tons of contained antimony. The United States mine row is withheld
// ("W") by USGS and excluded from its world total. Primary smelter output is
// the one Montana producer USGS describes, which is UAMY's Thompson Falls plant.

export const USGS_SOURCE_URL = "https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-antimony.pdf";

export interface CountryTons {
  country: string;
  tons: number;
}

/** 2025e world mine production, largest first. USGS world total (rounded): 110,000. */
export const WORLD_MINE_2025: readonly CountryTons[] = [
  { country: "China", tons: 40_000 },
  { country: "Russia", tons: 32_000 },
  { country: "Tajikistan", tons: 22_000 },
  { country: "Bolivia", tons: 5_000 },
  { country: "Burma", tons: 4_500 },
  { country: "Turkey", tons: 3_000 },
  { country: "Australia", tons: 1_300 },
  { country: "Kazakhstan", tons: 800 },
  { country: "Kyrgyzstan", tons: 700 },
  { country: "Mexico", tons: 600 },
  { country: "Pakistan", tons: 260 },
  { country: "Vietnam", tons: 220 },
  { country: "Laos", tons: 200 },
  { country: "Iran", tons: 90 },
  { country: "Guatemala", tons: 50 },
];

/** 2024 mine production for the leaders, from the same USGS table. */
export const WORLD_MINE_2024: Readonly<Record<string, number>> = {
  China: 40_000,
  Russia: 40_000,
  Tajikistan: 22_000,
  Bolivia: 5_300,
  Burma: 4_500,
  Turkey: 3_000,
  Australia: 1_270,
};

export const WORLD_MINE_TOTAL_2025 = 110_000;

/** Reserves by country (USGS lists the world as >2,000,000; NA rows omitted).
 * United States = company-reported probable reserves at Stibnite Gold, Idaho. */
export const RESERVES: readonly CountryTons[] = [
  { country: "China", tons: 830_000 },
  { country: "Russia", tons: 350_000 },
  { country: "Bolivia", tons: 310_000 },
  { country: "Kyrgyzstan", tons: 260_000 },
  { country: "Burma", tons: 140_000 },
  { country: "Australia", tons: 110_000 },
  { country: "Turkey", tons: 99_000 },
  { country: "Canada", tons: 78_000 },
  { country: "United States", tons: 60_000 },
  { country: "Tajikistan", tons: 60_000 },
  { country: "Vietnam", tons: 54_000 },
  { country: "Pakistan", tons: 26_000 },
  { country: "Mexico", tons: 18_000 },
];

export interface UsSupplyYear {
  year: number;
  /** Primary smelter output: UAMY's Thompson Falls plant. */
  primary: number;
  /** Secondary antimony, mostly antimonial lead from spent batteries. */
  secondary: number;
  apparentConsumption: number;
  /** USGS net import reliance, percent of apparent consumption. */
  importReliance: number;
  /** Average metal price, USD per pound (Argus, 99.65% min, CIF). */
  pricePerLb: number;
  estimate?: boolean;
}

/** USGS MCS 2026 salient statistics, United States. 2025 is the USGS estimate. */
export const US_SUPPLY: readonly UsSupplyYear[] = [
  { year: 2021, primary: 0, secondary: 4_050, apparentConsumption: 27_800, importReliance: 85, pricePerLb: 5.31 },
  { year: 2022, primary: 586, secondary: 4_100, apparentConsumption: 24_500, importReliance: 81, pricePerLb: 6.18 },
  { year: 2023, primary: 452, secondary: 3_490, apparentConsumption: 20_700, importReliance: 81, pricePerLb: 5.49 },
  { year: 2024, primary: 588, secondary: 3_330, apparentConsumption: 28_600, importReliance: 86, pricePerLb: 10.24 },
  { year: 2025, primary: 700, secondary: 3_500, apparentConsumption: 45_000, importReliance: 91, pricePerLb: 25, estimate: true },
];

export interface ShareSlice {
  label: string;
  pct: number;
}

/** USGS import sources 2021-2024, total metal and oxide. */
export const IMPORT_SOURCES: readonly ShareSlice[] = [
  { label: "China", pct: 55 },
  { label: "Belgium", pct: 12 },
  { label: "Thailand", pct: 8 },
  { label: "India", pct: 6 },
  { label: "Other", pct: 19 },
];

/** USGS leading US end uses, 2025. */
export const END_USES: readonly ShareSlice[] = [
  { label: "Flame retardants and metal products", pct: 49 },
  { label: "Antimonial lead and ammunition", pct: 40 },
  { label: "Ceramics, glass and rubber", pct: 11 },
];

export interface PolicyMark {
  date: string;
  label: string;
  short: string;
  detail: string;
  sourceUrl: string;
  future?: boolean;
}

/** Last day of China's suspension; the US ban returns after it unless extended. */
export const SUSPENSION_END = "2026-11-27";

/** China's antimony export regime toward the United States (MOFCOM announcements). */
export const POLICY_MARKS: readonly PolicyMark[] = [
  {
    date: "2024-08-15",
    label: "Licensing announced",
    short: "Licensing",
    detail: "MOFCOM and customs Announcement No. 33 put antimony ores, metal and compounds under export licensing from September 15, 2024.",
    sourceUrl: "https://www.iea.org/policies/26793-export-controls-on-antimony-and-other-items",
  },
  {
    date: "2024-12-03",
    label: "US exports banned",
    short: "US ban",
    detail: "Announcement No. 46 said dual-use antimony exports to the United States would in principle not be licensed.",
    sourceUrl: "https://exportcontrol.mofcom.gov.cn/article/zcfg/gnzcfg/zcfggzqd/202412/1072.html",
  },
  {
    date: "2025-11-09",
    label: "Ban suspended",
    short: "Ban paused",
    detail: "Announcement No. 72 suspended the US prohibition through November 27, 2026. Licensing stays in force and military end users remain barred.",
    sourceUrl: "https://fastmarkets.com/insights/china-suspends-export-prohibition-on-superhard-materials-us",
  },
  {
    date: SUSPENSION_END,
    label: "Pause ends",
    short: "Pause ends",
    detail: "The US prohibition returns after this date unless Beijing extends the suspension.",
    sourceUrl: "https://fastmarkets.com/insights/china-suspends-export-prohibition-on-superhard-materials-us",
    future: true,
  },
];
