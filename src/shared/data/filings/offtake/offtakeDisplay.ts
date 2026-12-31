import type { EcosystemRecord } from "../../../support/model/types";
import logos from "./offtakeLogos.json";

/**
 * What sits behind a logo in its square avatar. `dark` is the card's own
 * ground; `light` is the one neutral light backing for marks drawn in dark ink;
 * a colour is the artwork's own solid ground, extended to the square so an
 * opaque rectangular logo never reads as a letterboxed strip.
 */
export type OfftakeBacking = "dark" | "light" | `#${string}`;
export interface OfftakeLogoAsset {
  src: string;
  /** Where the file was taken from: provenance, kept with the asset. */
  source: string;
  website?: string;
  backing?: OfftakeBacking;
  /** The artwork carries an opaque white ground: blend it into the backing instead of showing a box. */
  blend?: "multiply";
  /** `tight`: a small mark sits on a thinner margin, larger inside the same square. */
  inset?: "tight";
  verified?: string;
  note?: string;
}
const LOGOS = logos as Record<string, OfftakeLogoAsset>;

export function offtakeLogo(record: EcosystemRecord): OfftakeLogoAsset | undefined {
  const key = record.Ticker === "AT4.AX" ? "TMGLF" : record.Ticker;
  return key ? LOGOS[key] : undefined;
}

/** A counterparty the disclosures do not name. Nothing may suggest who it is. */
export function isUndisclosedCounterparty(record: Pick<EcosystemRecord, "Business_Name">): boolean {
  const name = record.Business_Name?.trim() ?? "";
  return !name || /^(undisclosed|unnamed|unknown)\b/i.test(name);
}

/** Named public bodies with no company mark: drawn with a neutral institutional icon. */
const INSTITUTION = /\b(Defense Logistics Agency|Department of (Defense|War|Energy))\b/i;

export type OfftakeIdentity =
  | { kind: "logo"; logo: OfftakeLogoAsset; backing: OfftakeBacking; blend: "multiply" | null; tight: boolean }
  | { kind: "institution"; label: string }
  | { kind: "undisclosed"; label: string }
  | { kind: "none" };

/**
 * The avatar a card shows. An undisclosed counterparty gets the anonymous
 * icon even if a ticker happens to map to a logo, so no artwork can imply an
 * identity the company has not disclosed. A named agency gets the neutral
 * institutional icon. A named company without a verified asset shows nothing
 * rather than a placeholder.
 */
export function offtakeIdentity(record: EcosystemRecord): OfftakeIdentity {
  if (isUndisclosedCounterparty(record)) return { kind: "undisclosed", label: "Counterparty undisclosed" };
  const logo = offtakeLogo(record);
  if (logo) return { kind: "logo", logo, backing: logo.backing ?? "dark", blend: logo.blend ?? null, tight: logo.inset === "tight" };
  if (INSTITUTION.test(record.Business_Name)) return { kind: "institution", label: "U.S. government agency" };
  return { kind: "none" };
}

export function offtakeTicker(ticker: string): string {
  return (ticker ?? "").replace(/^ASX:/, "").replace(/\.(?:AX|ASX)\b/g, "");
}
export function offtakeLocation(record: EcosystemRecord): string {
  if (record.Ticker === "FXG.AX") return "Fairbanks, Alaska";
  if (record.Ticker === "MTM.AX") return "West Arunta, WA";
  return record.Region_District;
}
export function offtakeDate(value?: string): string {
  if (!value) return "Not recorded";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value.replace(" ", "T"));
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "Not recorded";
}
