#!/usr/bin/env node
/**
 * Generate bundled UAMY chart seed from Yahoo Finance v8 chart API.
 *
 * Usage: node scripts/research/market/generate-uamy-chart-seed.mjs
 */

import { writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SYMBOL = "UAMY";
const OUT_FILE = join(__dirname, "../../../src/shared/data/market/uamyChartSeed.json");

const TIERS = {
  "1m": { interval: "1m", range: "5d" },
  "5m": { interval: "5m", range: "1mo" },
  // 60 days (Yahoo's 15m limit and the tier's retention) so a fresh install's
  // 1M range is covered by 15m bars instead of falling back to hourly.
  "15m": { interval: "15m", range: "60d" },
  "1h": { interval: "1h", range: "2y" },
};

/** Deterministic daily history window: fixed 730-day chunks from 2000-01-01 UTC. */
const DAILY_HISTORY_START_SEC = 946_684_800;
const DAILY_CHUNK_SEC = 730 * 86_400;

const INTRADAY_TIERS = new Set(["1m", "5m", "15m", "1h"]);

/** Mirrors RETENTION_MS in chartSeriesTiers.ts: bars older than this are pruned at runtime anyway. */
const DAY_MS = 86_400_000;
const RETENTION_MS = { "1m": 7 * DAY_MS, "5m": 60 * DAY_MS, "15m": 60 * DAY_MS, "1h": 732 * DAY_MS };

function isRegularSessionBar(timeMs) {
  const etStr = new Date(timeMs).toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });
  const [hh, mm] = etStr.split(":").map(Number);
  const minuteOfDay = hh * 60 + mm;
  return minuteOfDay >= 570 && minuteOfDay <= 960;
}

/**
 * Yahoo serves float32 prices (4.730000019073486). Seven significant digits is
 * float32's own precision, so this recovers the intended decimal losslessly and
 * trims about a third off the bundled JSON.
 */
function price(value) {
  return value == null ? 0 : Number(value.toPrecision(7));
}

function parseYahooBars(timestamps, quote, resolution) {
  const bars = [];

  for (let i = 0; i < timestamps.length; i++) {
    if (quote.close?.[i] == null) continue;

    const time = timestamps[i] * 1000;
    if (resolution !== "1m" && INTRADAY_TIERS.has(resolution) && !isRegularSessionBar(time)) continue;

    bars.push({
      time,
      open: price(quote.open?.[i]),
      high: price(quote.high?.[i]),
      low: price(quote.low?.[i]),
      close: price(quote.close[i]),
      volume: quote.volume?.[i] ?? 0,
    });
  }

  return bars;
}

async function fetchYahooChart(resolution, url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) {
    throw new Error(`Yahoo chart fetch failed for ${resolution}: HTTP ${res.status}`);
  }

  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) {
    throw new Error(`Yahoo chart response missing result for ${resolution}`);
  }

  const timestamps = result.timestamp || [];
  const quote = result.indicators?.quote?.[0] || {};
  return parseYahooBars(timestamps, quote, resolution);
}

async function fetchTier(resolution, { interval, range }) {
  const url =
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(SYMBOL)}` +
    `?interval=${interval}&range=${range}&includePrePost=${resolution === "1m" ? "true" : "false"}`;

  const bars = await fetchYahooChart(resolution, url);
  bars.sort((a, b) => a.time - b.time);
  return bars;
}

async function fetchDailyTier() {
  const endSec = Math.floor(Date.now() / 1000);
  const byTime = new Map();

  for (let period1 = DAILY_HISTORY_START_SEC; period1 < endSec; period1 += DAILY_CHUNK_SEC) {
    const period2 = Math.min(period1 + DAILY_CHUNK_SEC, endSec);
    const url =
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(SYMBOL)}` +
      `?interval=1d&period1=${period1}&period2=${period2}&includePrePost=false`;

    const bars = await fetchYahooChart("1d", url);
    for (const bar of bars) {
      byTime.set(bar.time, bar);
    }
  }

  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

async function main() {
  const tiers = {};

  for (const [resolution, params] of Object.entries(TIERS)) {
    const cutoff = Date.now() - RETENTION_MS[resolution];
    tiers[resolution] = (await fetchTier(resolution, params)).filter((bar) => bar.time >= cutoff);
    console.log(`${resolution}: ${tiers[resolution].length}`);
  }

  tiers["1d"] = await fetchDailyTier();
  console.log(`1d: ${tiers["1d"].length}`);

  const snapshot = {
    version: 1,
    symbol: SYMBOL,
    generatedAt: Date.now(),
    tiers,
  };

  writeFileSync(OUT_FILE, `${JSON.stringify(snapshot)}\n`, "utf8");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
