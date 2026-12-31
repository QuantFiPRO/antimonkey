import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { validateChartSnapshot, CHART_SNAPSHOT_VERSION } from "../../../shared/utils/chart/series/chartSeries";
import type { PublicMarketData } from "../../../shared/utils/market/sessions/prices/yahooMarket";

interface MarketState {
  data: PublicMarketData | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
}
const MarketContext = createContext<MarketState>({ data: null, loading: true, refreshing: false, error: null });

export function validatePublicMarketData(value: unknown): PublicMarketData | null {
  if (!value || typeof value !== "object") return null;
  const data = value as PublicMarketData;
  if (data.symbol !== "UAMY" || !Number.isFinite(data.fetchedAt) || !data.quote || data.quote.symbol !== "UAMY") return null;
  if (![data.quote.price, data.quote.changePercent, data.quote.previousClose, data.quote.open,
    data.quote.high, data.quote.low, data.quote.volume, data.quote.vwap].every(Number.isFinite) || data.quote.price <= 0) return null;
  if (data.marketCap !== null && (!Number.isFinite(data.marketCap) || data.marketCap <= 0)) return null;
  if (data.nextEarningsDate !== null && (typeof data.nextEarningsDate !== "string" || Number.isNaN(Date.parse(data.nextEarningsDate)))) return null;
  if (!validateChartSnapshot({ version: CHART_SNAPSHOT_VERSION, symbol: data.symbol, generatedAt: data.fetchedAt, tiers: data.tiers })) return null;
  return data;
}

/** The Worker answers each poll with the interval to use next (X-Market-Poll): 30 s while quiet, longer when busy. */
const POLL_HEADER = "X-Market-Poll";
const DEFAULT_POLL_MS = 60_000;
const MIN_POLL_MS = 30_000;
const MAX_POLL_MS = 15 * 60_000;

/** The Worker's interval hint, clamped to 30 s–15 min; missing or malformed keeps the 60 s default. */
export function pollIntervalMs(hint: string | null): number {
  const seconds = Number(hint);
  return hint && Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.max(seconds * 1000, MIN_POLL_MS), MAX_POLL_MS) : DEFAULT_POLL_MS;
}

/** A quote older than one interval plus a minute is dropped rather than shown as current. */
export const maxQuoteAgeMs = (pollMs: number) => pollMs + 60_000;

/** How long to wait after a paused (503 + Retry-After) answer: at least one poll, at most 15 minutes. */
export function retryDelayMs(retryAfter: string | null, pollMs = DEFAULT_POLL_MS): number {
  const seconds = Number(retryAfter);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.max(seconds * 1000, pollMs), MAX_POLL_MS) : pollMs;
}

/**
 * One current quote for the whole public app, refreshed while the tab is visible at the interval the Worker asks for.
 * A failed poll keeps the last quote while it is still within maxQuoteAgeMs; a paused API's Retry-After is honoured.
 */
export function PublicMarketProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MarketState>({ data: null, loading: true, refreshing: true, error: null });
  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    let lastAttempt = 0;
    let notBefore = 0;
    let pollMs = DEFAULT_POLL_MS;
    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      if (!controller.signal.aborted) timer = window.setTimeout(() => void refresh(), Math.max(pollMs, notBefore - Date.now()));
    };
    const refresh = async () => {
      if (inFlight) return;
      if (document.visibilityState === "hidden" || Date.now() < notBefore) { schedule(); return; }
      inFlight = true;
      lastAttempt = Date.now();
      setState(previous => ({ ...previous, refreshing: true }));
      try {
        const response = await fetch("/api/market/UAMY", { signal: controller.signal, cache: "no-cache", headers: { [POLL_HEADER]: String(pollMs / 1000) } });
        if (response.headers.has(POLL_HEADER)) pollMs = pollIntervalMs(response.headers.get(POLL_HEADER));
        if (response.status === 503) notBefore = Date.now() + retryDelayMs(response.headers.get("Retry-After"), pollMs) - 1_000;
        if (!response.ok) throw new Error("Market data unavailable");
        const data = validatePublicMarketData(await response.json());
        if (!data || Date.now() - data.fetchedAt > maxQuoteAgeMs(pollMs) || data.fetchedAt > Date.now() + 60_000) throw new Error("Market data unavailable");
        if (!controller.signal.aborted) setState({ data, loading: false, refreshing: false, error: null });
      } catch {
        if (!controller.signal.aborted) setState(previous => previous.data && Date.now() - previous.data.fetchedAt <= maxQuoteAgeMs(pollMs)
          ? { ...previous, loading: false, refreshing: false }
          : { data: null, loading: false, refreshing: false, error: "Market data unavailable" });
      } finally {
        inFlight = false;
        schedule();
      }
    };
    const onVisible = () => { if (document.visibilityState === "visible" && Date.now() - lastAttempt >= pollMs) void refresh(); };
    void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => { controller.abort(); window.clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  return <MarketContext.Provider value={state}>{children}</MarketContext.Provider>;
}

export function usePublicMarket() { return useContext(MarketContext); }
