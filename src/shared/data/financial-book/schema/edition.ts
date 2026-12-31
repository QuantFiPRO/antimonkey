import ownership from "../editions/2026/ownership.json";
import dilution from "../editions/2026/dilution.json";
import developments from "../editions/2026/developments.json";
import prices from "../editions/2026/antimony-prices.json";
import type { AntimonyPriceSnapshot, DevelopmentsSnapshot, DilutionSnapshot, OwnershipSnapshot } from "./editionSchema";

/**
 * The edition the binder prints. Another year's book swaps these snapshots for
 * that year's files; pages, tabs and the physical model follow from them.
 */
export const BOOK_EDITION = {
  year: 2026,
  ownership: ownership as unknown as OwnershipSnapshot,
  dilution: dilution as unknown as DilutionSnapshot,
  developments: developments as unknown as DevelopmentsSnapshot,
  prices: prices as unknown as AntimonyPriceSnapshot,
} as const;

export type { AntimonyPriceSnapshot, DilutionQuarter, DilutionSnapshot, OwnershipSnapshot, RegisterRow } from "./editionSchema";
