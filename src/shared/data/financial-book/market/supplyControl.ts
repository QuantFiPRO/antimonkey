/**
 * Antimony global supply shares by stage, as printed in the European
 * Commission's 2023 critical raw materials study (Annex, "Global supply shares
 * and trade-related variable", printed page 78). Shares are the study's
 * 2016–2020 five-year averages. The processing stage combines antimony metal
 * and oxide and the study does not separate them; it may rest on trade data
 * rather than smelter output. Only the rows printed at 2.0% or more are kept;
 * the table has no "rest of world" row and none is computed here. Country
 * names follow the USGS spelling used on the same page: the study prints
 * Burma as "Myanmar" and Turkey as "Türkiye".
 */
export interface StageShare { country: string; isoCode: string; percent: number }

export const SUPPLY_CONTROL = {
  period: "2016–2020",
  source: {
    id: "ec-crm-2023-annex",
    title: "European Commission, Study on the Critical Raw Materials for the EU 2023 – Final Report, Annex: global supply shares (p. 78)",
    url: "https://ec.europa.eu/docsroom/documents/54114",
    publicationDate: "2023-03",
    doi: "10.2873/725585",
  },
  qualification: "Five-year averages, 2016–2020. Processing combines antimony metal and oxide and may be measured from trade rather than smelter output.",
  extraction: [
    { country: "China", isoCode: "CN", percent: 56.4 }, { country: "Tajikistan", isoCode: "TJ", percent: 20.3 }, { country: "Russia", isoCode: "RU", percent: 11.6 },
    { country: "Burma", isoCode: "MM", percent: 2.9 }, { country: "Turkey", isoCode: "TR", percent: 2.5 }, { country: "Australia", isoCode: "AU", percent: 2.2 },
    { country: "Bolivia", isoCode: "BO", percent: 2.0 },
  ] as StageShare[],
  processing: [
    { country: "China", isoCode: "CN", percent: 51.8 }, { country: "Belgium", isoCode: "BE", percent: 8.6 }, { country: "Vietnam", isoCode: "VN", percent: 6.4 },
    { country: "France", isoCode: "FR", percent: 5.9 }, { country: "Thailand", isoCode: "TH", percent: 3.6 }, { country: "Burma", isoCode: "MM", percent: 3.6 },
    { country: "Tajikistan", isoCode: "TJ", percent: 3.5 }, { country: "Bolivia", isoCode: "BO", percent: 2.2 }, { country: "Korea, South", isoCode: "KR", percent: 2.2 },
    { country: "India", isoCode: "IN", percent: 2.0 }, { country: "Japan", isoCode: "JP", percent: 2.0 },
  ] as StageShare[],
} as const;
