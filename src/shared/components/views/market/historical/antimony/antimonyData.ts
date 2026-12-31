import bundle from "../../../../../data/antimony/antimonyPrices.json";

/** One price series as the evidence files describe it (see build-antimony-prices.mjs). */
export type AntimonySeriesId = "dealer" | "quarterly" | "census" | "market" | "mcs" | "ds140";

export interface AntimonySeries {
  id: AntimonySeriesId;
  label: string;
  short: string;
  cadence: "Monthly" | "Quarterly" | "Annual" | "Point";
  product: string;
  basis: string;
  publisher: string;
  sourceUrl: string;
  color: string;
}

export interface AntimonyPoint {
  series: AntimonySeriesId;
  /** As published: `YYYY`, `YYYY-Qn`, `YYYY-MM` or `YYYY-MM-DD`. */
  date: string;
  /** Chart position: mid-year, mid-month or the day itself, in UTC ms. */
  time: number;
  usdPerT: number;
  /** The same price in dollars of the latest CPI month (`REAL_BASE`). */
  realUsdPerT: number;
  sourceUrl: string;
  note: string | null;
  /** Census only: tonnes imported that month. */
  tonnes: number | null;
  /** Census months below the volume floor: listed, never drawn. */
  thin: boolean;
}

interface BundleRow { s: string; d: string; v: number; r: number; u?: string; n?: string; q?: number; thin?: boolean }

export const LB_PER_T = 2204.62262;
export const THIN_IMPORT_TONNES: number = bundle.thinImportTonnes;
/** The CPI month real prices are stated in, and the months whose CPI is an estimate. */
export const REAL_BASE: string = bundle.realBase;
export const REAL_ESTIMATED_MONTHS: string[] = bundle.realEstimatedMonths;

/** Draw order back to front; the legend and table read front to back. */
const SERIES_ORDER: AntimonySeriesId[] = ["ds140", "mcs", "census", "quarterly", "dealer", "market"];
const COLORS: Record<AntimonySeriesId, string> = {
  ds140: "#72b6e3",
  mcs: "#a9c7ff",
  census: "#c9a26b",
  quarterly: "#cbd5e1",
  dealer: "#e8e8e8",
  market: "#f0abfc",
};

const rawSeries = bundle.series as Record<string, Omit<AntimonySeries, "id" | "color">>;
export const SERIES: AntimonySeries[] = SERIES_ORDER
  .filter((id) => rawSeries[id])
  .map((id) => ({ ...rawSeries[id], id, color: COLORS[id] }));
export const SERIES_BY_ID = Object.fromEntries(SERIES.map((series) => [series.id, series])) as Record<AntimonySeriesId, AntimonySeries>;

/** Where a published date sits on the time axis. */
export function dateToTime(date: string): number {
  const quarter = /^(\d{4})-Q([1-4])$/.exec(date);
  if (quarter) return Date.UTC(Number(quarter[1]), Number(quarter[2]) * 3 - 2, 15);
  const [year, month, day] = date.split("-").map(Number);
  if (month === undefined) return Date.UTC(year, 6, 1);
  if (day === undefined) return Date.UTC(year, month - 1, 15);
  return Date.UTC(year, month - 1, day);
}

export const POINTS: AntimonyPoint[] = (bundle.rows as BundleRow[]).map((row) => {
  const series = row.s as AntimonySeriesId;
  return {
    series, date: row.d, time: dateToTime(row.d), usdPerT: row.v, realUsdPerT: row.r,
    sourceUrl: row.u ?? rawSeries[series].sourceUrl, note: row.n ?? null,
    tonnes: row.q ?? null, thin: row.thin === true,
  };
}).sort((a, b) => a.time - b.time);

/** Drawable points per series, oldest first. */
export const POINTS_BY_SERIES = Object.fromEntries(SERIES.map((series) => [
  series.id, POINTS.filter((point) => point.series === series.id && !point.thin),
])) as Record<AntimonySeriesId, AntimonyPoint[]>;

export type PriceUnit = "t" | "lb";

export const inUnit = (usdPerT: number, unit: PriceUnit) => unit === "t" ? usdPerT : usdPerT / LB_PER_T;

export function formatPrice(usdPerT: number, unit: PriceUnit, compact = false): string {
  const value = inUnit(usdPerT, unit);
  if (unit === "lb") return compact ? `$${Number(value.toFixed(2))}` : `$${value.toFixed(value < 10 ? 2 : 1)}`;
  if (compact && value >= 10_000) return `$${Number((value / 1000).toFixed(value >= 100_000 ? 0 : 1))}k`;
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The published date at its own precision: `1915`, `Q3 2008`, `Sep 2026`, `May 26, 2026`. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  if (!month) return year;
  if (month.startsWith("Q")) return `${month} ${year}`;
  const name = MONTHS[Number(month) - 1];
  return day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`;
}
