import type { QuoteData, KeyStats } from "../../../../support/model/types";
import type { ChartBar, ChartResolution } from "../../../chart/series/chartSeries";

interface YahooChart {
  chart?: { result?: Array<{
    meta: { symbol?: string; regularMarketPrice?: number; previousClose?: number; chartPreviousClose?: number;
      regularMarketTime?: number;
      marketCap?: number; regularMarketDayHigh?: number; regularMarketDayLow?: number; dataGranularity?: string };
    timestamp?: number[];
    indicators?: { quote?: Array<{ open?: (number | null)[]; high?: (number | null)[];
      low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }> };
  }> };
}

/** Pure Yahoo parsers shared by the native adapter and the public market service. */
export function parseYahooQuote(data: unknown, symbol: string): QuoteData | null {
  const result = (data as YahooChart | null)?.chart?.result?.[0];
  if (!result?.meta) return null;
  const timestamps = result.timestamp ?? [];
  const quotes = result.indicators?.quote?.[0] ?? {};
  const last = timestamps.length - 1;
  if (last < 0) return null;
  const price = result.meta.regularMarketPrice ?? quotes.close?.[last] ?? 0;
  if (!Number.isFinite(price) || price <= 0) return null;
  // chartPreviousClose is the range-start close, not necessarily yesterday.
  const previousClose = (last >= 1 ? quotes.close?.[last - 1] : null)
    ?? result.meta.previousClose ?? result.meta.chartPreviousClose ?? 0;
  const high = quotes.high?.[last] ?? 0;
  const low = quotes.low?.[last] ?? 0;
  const close = quotes.close?.[last] ?? 0;
  const change = price - previousClose;
  return {
    symbol: result.meta.symbol || symbol, price, previousClose, change,
    timestamp: result.meta.regularMarketTime ? result.meta.regularMarketTime * 1000 : undefined,
    changePercent: previousClose !== 0 ? change / previousClose * 100 : 0,
    volume: quotes.volume?.[last] ?? 0, high, low, open: quotes.open?.[last] ?? 0,
    vwap: (high + low + close) / 3,
    date: new Date(timestamps[last] * 1000).toLocaleDateString("en-US"),
    marketCap: result.meta.marketCap ?? 0,
    dayHigh: result.meta.regularMarketDayHigh ?? high, dayLow: result.meta.regularMarketDayLow ?? low,
  };
}

function rawNumber(value: unknown): number {
  const raw = value && typeof value === "object" && "raw" in value ? (value as { raw: unknown }).raw : value;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
}

export function parseYahooKeyStats(data: unknown, now = Date.now()): KeyStats | null {
  const result = (data as { quoteSummary?: { result?: Array<Record<string, Record<string, unknown>>> } })?.quoteSummary?.result?.[0];
  if (!result) return null;
  const dks = result.defaultKeyStatistics ?? {};
  const sd = result.summaryDetail ?? {};
  const earnings = result.calendarEvents?.earnings as { earningsDate?: unknown } | undefined;
  const values = Array.isArray(earnings?.earningsDate) ? earnings.earningsDate : [earnings?.earningsDate];
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  let nextEarningsDate: number | undefined;
  for (const value of values) {
    const time = rawNumber(value) * 1000;
    if (time > 0 && time >= today.getTime() && (nextEarningsDate === undefined || time < nextEarningsDate)) {
      nextEarningsDate = time;
    }
  }
  return {
    marketCap: rawNumber(sd.marketCap), avgVolume: rawNumber(sd.averageVolume), avgVolume10D: rawNumber(sd.averageVolume10days),
    nextEarningsDate: nextEarningsDate ? new Date(nextEarningsDate) : null,
    sharesShort: rawNumber(dks.sharesShort), shortRatio: rawNumber(dks.shortRatio), shortPercentOfFloat: rawNumber(dks.shortPercentOfFloat),
    sharesOutstanding: rawNumber(dks.sharesOutstanding) || rawNumber(dks.impliedSharesOutstanding), floatShares: rawNumber(dks.floatShares),
    heldPercentInsiders: rawNumber(dks.heldPercentInsiders), heldPercentInstitutions: rawNumber(dks.heldPercentInstitutions),
  };
}

export function parseYahooBars(data: unknown, expectedResolution?: ChartResolution): ChartBar[] {
  const result = (data as YahooChart | null)?.chart?.result?.[0];
  if (expectedResolution && result?.meta?.dataGranularity !== expectedResolution) return [];
  const quotes = result?.indicators?.quote?.[0];
  if (!result?.timestamp || !quotes) return [];
  return result.timestamp.flatMap((timestamp, index) => {
    const close = quotes.close?.[index];
    if (close == null || !Number.isFinite(close) || close <= 0) return [];
    return [{ time: timestamp * 1000, close, open: quotes.open?.[index] ?? close,
      high: quotes.high?.[index] ?? close, low: quotes.low?.[index] ?? close, volume: quotes.volume?.[index] ?? 0 }];
  });
}

/** Only public market fields cross this service boundary; no account or operator data. */
export interface PublicMarketData {
  symbol: "UAMY";
  fetchedAt: number;
  quote: QuoteData;
  marketCap: number | null;
  nextEarningsDate: string | null;
  tiers: Record<ChartResolution, ChartBar[]>;
}
/** A single bounded request covers the rolling week, including its oldest
 * partial session. Shared by the desktop fetcher and public market service. */
export function yahooIntradayQuery(now: number): string {
  const end = Math.floor(now / 1000);
  return `interval=1m&period1=${end - 7 * 86_400}&period2=${end}&includePrePost=true`;
}
