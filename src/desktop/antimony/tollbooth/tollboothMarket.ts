import { RADAR_FALLBACK_SECTOR, RADAR_SECTORS, RELATIONSHIP_ORDER, type Relationship } from "./tollboothChain";
import type { OfftakeRow } from "./tollboothLine";
import type { CountryTons, UsSupplyYear } from "./tollboothSupply";

// ---- The Chokepoint -------------------------------------------------------------

export type SupplyCell = "primary" | "secondary" | "imports";

/** One cell per `unit` tons of apparent consumption: primary, then secondary, then everything imported. */
export function supplyCells(year: UsSupplyYear, unit = 100): SupplyCell[] {
  const total = Math.round(year.apparentConsumption / unit);
  const primary = Math.min(total, Math.round(year.primary / unit));
  const secondary = Math.min(total - primary, Math.round(year.secondary / unit));
  const cells: SupplyCell[] = [];
  for (let i = 0; i < total; i += 1) cells.push(i < primary ? "primary" : i < primary + secondary ? "secondary" : "imports");
  return cells;
}

export interface OreSegment {
  label: string;
  tons: number;
  share: number;
  members?: string[];
}

/** The largest `keep` producers, then one aggregated remainder against `total`. */
export function oreSegments(rows: readonly CountryTons[], total: number, keep: number): OreSegment[] {
  const sorted = [...rows].sort((a, b) => b.tons - a.tons);
  const head = sorted.slice(0, keep);
  const tail = sorted.slice(keep);
  const restTons = Math.max(0, total - head.reduce((sum, r) => sum + r.tons, 0));
  const segments: OreSegment[] = head.map((r) => ({ label: r.country, tons: r.tons, share: r.tons / total }));
  if (restTons > 0) segments.push({ label: "Other", tons: restTons, share: restTons / total, members: tail.map((r) => r.country) });
  return segments;
}

const ET_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

export function dayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000;
}

export function isoFromDayNumber(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** Whole calendar days from today (US Eastern) to `isoDate`. */
export function daysUntil(isoDate: string, now: Date = new Date()): number {
  return dayNumber(isoDate) - dayNumber(ET_DATE.format(now));
}

// ---- Feed Radar -------------------------------------------------------------------

export interface RadarPoint {
  row: OfftakeRow;
  sector: string;
  /** Radians clockwise from north. */
  angle: number;
  /** 0 at Thompson Falls, 1 at the outer ring. */
  radius: number;
  relationship: Relationship;
  size: number;
}

export const RADAR_MIN_SCORE = 35;

export function scoreRadius(score: number): number {
  const t = (100 - score) / (100 - RADAR_MIN_SCORE);
  return Math.min(1, Math.max(0.1, 0.1 + 0.9 * t));
}

export function primaryRelationship(relationships: readonly string[] | null | undefined): Relationship {
  const set = new Set((relationships ?? []).map((r) => r.trim()));
  return RELATIONSHIP_ORDER.find((r) => set.has(r)) ?? "Potential Partner";
}

export function radarSector(row: Pick<OfftakeRow, "Region_District" | "Country">): string {
  const region = RADAR_SECTORS.find((s) => s.match.test(row.Region_District ?? ""));
  if (region) return region.key;
  return RADAR_SECTORS.find((s) => s.match.test(row.Country ?? ""))?.key ?? RADAR_FALLBACK_SECTOR;
}

/** Scored candidates only. Within a sector the best fit sits on the bearing and the rest fan out to either side so markers never stack. */
export function radarPoints(rows: readonly OfftakeRow[]): RadarPoint[] {
  const bySector = new Map<string, OfftakeRow[]>();
  for (const row of rows.filter((r) => r.Tollbooth_Score > 0)) {
    const key = radarSector(row);
    bySector.set(key, [...(bySector.get(key) ?? []), row]);
  }
  const points: RadarPoint[] = [];
  for (const sector of RADAR_SECTORS) {
    const members = (bySector.get(sector.key) ?? []).sort((a, b) => b.Tollbooth_Score - a.Tollbooth_Score);
    const step = members.length > 1 ? Math.min(13, 44 / (members.length - 1)) : 0;
    members.forEach((row, index) => {
      const offset = index === 0 ? 0 : (index % 2 === 1 ? 1 : -1) * Math.ceil(index / 2) * step;
      const cap = row.Market_Cap > 0 ? row.Market_Cap : 0;
      points.push({
        row,
        sector: sector.key,
        angle: ((sector.bearing + offset) * Math.PI) / 180,
        radius: scoreRadius(row.Tollbooth_Score),
        relationship: primaryRelationship(row.Relationship),
        size: cap > 0 ? Math.min(11, 4 + 7 * Math.sqrt(cap / 2.5e9)) : 3.5,
      });
    });
  }
  return points;
}

// ---- Formatting -------------------------------------------------------------------

/** Empty for a missing or non-positive value: missing stays missing. */
export function compactUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value >= 1e9) return `$${(value / 1e9).toFixed(value >= 1e10 ? 0 : 1)}B`;
  if (value >= 1e6) return `$${Math.round(value / 1e6)}M`;
  return `$${Math.round(value / 1e3)}K`;
}

export function signedPct(value: number, digits = 1): string {
  const pct = value * 100;
  if (Math.abs(pct) < 0.05) return "0.0%";
  return `${pct > 0 ? "+" : "−"}${Math.abs(pct).toFixed(digits)}%`;
}

const DATE_LABEL = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function fmtIsoDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return DATE_LABEL.format(new Date(Date.UTC(y, m - 1, d)));
}

export function fmtTons(tons: number): string {
  return `${Math.round(tons).toLocaleString("en-US")} t`;
}

export function titleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}
