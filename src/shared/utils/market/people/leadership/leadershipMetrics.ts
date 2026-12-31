import type { QuoteData } from "../../../../support/model/types";
import { closeOnOrBefore, etDayKey, type DailyClose } from "../../sessions/prices/history/closeOnDate";
import { parseJoined } from "../tenure";

export interface ExecutiveCompensationRecord {
  id: string;
  symbol: string;
  exec_name: string;
  fiscal_year: number;
  total: number | null;
  source_filing_date: string;
  source_url: string;
}

const normalizedName = (name: string) => name.toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
// Explicit roster aliases; never guess compensation from a shared surname.
const NAME_ALIASES: Record<string, string> = {
  "rick isaak": "richard r isaak",
  "john gustavsen": "john c gustavsen",
};
const compensationName = (name: string) => NAME_ALIASES[normalizedName(name)] ?? normalizedName(name);

export function latestCompensationFor(name: string, records: readonly ExecutiveCompensationRecord[]): ExecutiveCompensationRecord | null {
  return records.filter(record => record.symbol === "UAMY" && compensationName(record.exec_name) === compensationName(name))
    .sort((a, b) => b.fiscal_year - a.fiscal_year || b.source_filing_date.localeCompare(a.source_filing_date))[0] ?? null;
}

export function compensationLabel(record: ExecutiveCompensationRecord | null): string {
  return record?.total != null && Number.isFinite(record.total) && record.total >= 0
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(record.total)
    : "Not available";
}

export function stockChangeSinceJoined(
  bars: readonly DailyClose[], joined: string, currentDay: string,
  quote?: Pick<QuoteData, "symbol" | "price" | "timestamp"> | null,
): { percent: number; baseline: DailyClose; latest: DailyClose; approximate: boolean; liveQuote: boolean } | null {
  const parsed = parseJoined(joined);
  if (!parsed) return null;
  const date = parsed.date;
  // parseJoined uses local calendar dates; do not shift these through UTC/ET.
  const start = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  if (start > currentDay) return null;
  const baseline = closeOnOrBefore(bars, start);
  const quoteDate = new Date(quote?.timestamp ?? NaN);
  const quoteDay = Number.isFinite(quoteDate.getTime()) ? etDayKey(quoteDate.toISOString()) : "";
  const liveQuote = quote?.symbol === "UAMY" && Number.isFinite(quote.price) && quote.price > 0 && quoteDay === currentDay;
  const latest = liveQuote ? { date: quoteDay, close: quote.price } : closeOnOrBefore(bars, currentDay);
  if (!baseline || !latest || !Number.isFinite(baseline.close) || !Number.isFinite(latest.close) || latest.date < baseline.date) return null;
  const percent = (latest.close / baseline.close - 1) * 100;
  return Number.isFinite(percent) ? { percent, baseline, latest, approximate: !parsed.exact, liveQuote } : null;
}
