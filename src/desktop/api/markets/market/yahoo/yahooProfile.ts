import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import type { KeyStats } from "../../../../../shared/support/model/types";
import { parseYahooKeyStats } from "../../../../../shared/utils/market/sessions/prices/yahooMarket";

// Yahoo Finance crumb auth — required for v10 quoteSummary
let cachedCrumb: string | null = null;
let crumbExpiry = 0;

async function getYahooCrumb(): Promise<string | null> {
  if (cachedCrumb && Date.now() < crumbExpiry) return cachedCrumb;
  try {
    // Step 1: Hit consent/login page to get cookies
    await tauriFetch("https://fc.yahoo.com/", {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    // Step 2: Get crumb using session cookies
    const crumbRes = await tauriFetch(
      "https://query2.finance.yahoo.com/v1/test/getcrumb",
      {
        method: "GET",
        headers: { "User-Agent": "Mozilla/5.0" },
      }
    );
    if (crumbRes.status !== 200) {
      console.error("[Yahoo] crumb fetch failed:", crumbRes.status);
      return null;
    }
    const crumb = await crumbRes.text();
    if (!crumb || crumb.includes("<")) {
      console.error("[Yahoo] crumb response invalid:", crumb.slice(0, 100));
      return null;
    }
    cachedCrumb = crumb.trim();
    crumbExpiry = Date.now() + 30 * 60 * 1000; // cache 30 min
    return cachedCrumb;
  } catch (err) {
    console.error("[Yahoo] crumb error:", err);
    return null;
  }
}

export async function fetchKeyStats(symbol: string): Promise<KeyStats | null> {
  // Primary: quoteSummary v10 (has short interest + key stats)
  const v10 = await fetchKeyStatsV10(symbol);
  // Keyless Yahoo only. The former InfluxDB (Fintel) institutional overlay
  // fed a field nothing displays, and cost the Dashboard a private query.
  return v10 || await fetchKeyStatsV8(symbol);
}

async function fetchKeyStatsV10(symbol: string): Promise<KeyStats | null> {
  try {
    const crumb = await getYahooCrumb();
    if (!crumb) return null;
    const modules = "defaultKeyStatistics,summaryDetail,financialData,calendarEvents";
    const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules}&crumb=${encodeURIComponent(crumb)}`;
    const res = await tauriFetch(url, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (res.status !== 200) return null;
    return parseYahooKeyStats(await res.json());
  } catch (err) {
    console.error("[Yahoo] v10 error:", err);
    return null;
  }
}

async function fetchKeyStatsV8(symbol: string): Promise<KeyStats | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=3mo&includePrePost=false`;
    const res = await tauriFetch(url, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (res.status !== 200) return null;

    const data = await res.json();
    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta) return null;

    const quotes = data.chart.result[0].indicators?.quote?.[0];
    // Compute average volume from last 30 bars
    const volumes = (quotes?.volume || []).filter((v: number | null) => v != null) as number[];
    const last30 = volumes.slice(-30);
    const avgVol = last30.length > 0 ? last30.reduce((a: number, b: number) => a + b, 0) / last30.length : 0;
    const last10 = volumes.slice(-10);
    const avgVol10 = last10.length > 0 ? last10.reduce((a: number, b: number) => a + b, 0) / last10.length : 0;

    return {
      marketCap: meta.marketCap ?? 0,
      avgVolume: Math.round(avgVol),
      avgVolume10D: Math.round(avgVol10),
      nextEarningsDate: null,
      sharesShort: 0, // not available from v8
      shortRatio: 0,
      shortPercentOfFloat: 0,
      sharesOutstanding: 0,
      floatShares: 0,
      heldPercentInsiders: 0,
      heldPercentInstitutions: 0,
    };
  } catch (err) {
    console.error("[Yahoo] v8 fallback error:", err);
    return null;
  }
}
