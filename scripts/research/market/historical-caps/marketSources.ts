/**
 * The two price inputs the Historical page itself reads: the uamy_stock daily
 * bars in InfluxDB and Yahoo's split events. Influx is reached with the same
 * desktop configuration keys the Tauri side uses (process environment first,
 * then the checkout's ignored .env), so no host or credential lives in source.
 */
import { readFile } from "node:fs/promises";
import { mergeDailyBars, toSessionDate, type DailyBar, type SplitEvent } from "../../../../src/shared/utils/market/historical/series/historicalSeries.ts";

async function desktopConfig(envPath: string): Promise<Record<string, string>> {
  const file: Record<string, string> = {};
  const text = await readFile(envPath, "utf8").catch(() => "");
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) file[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  const pick = (...keys: string[]) => keys.map(key => process.env[key]?.trim() || file[key]?.trim()).find(Boolean) ?? "";
  return { url: pick("ANTIMONKEY_INFLUX_URL"), org: pick("ANTIMONKEY_INFLUX_ORG"), token: pick("ANTIMONKEY_INFLUX_TOKEN", "VITE_INFLUX_TOKEN") };
}

/** Parse Influx's CSV for one pivoted measurement into session bars. */
export function barsFromInfluxCsv(csv: string): DailyBar[] {
  const lines = csv.trim().split(/\r?\n/);
  let headers: string[] = [];
  const bars: DailyBar[] = [];
  for (const line of lines) {
    if (!line.trim()) { headers = []; continue; }
    if (line.startsWith("#")) continue;
    const values = line.split(",");
    if (headers.length === 0) { headers = values.map(value => value.trim()); continue; }
    const at = (name: string) => values[headers.indexOf(name)]?.trim() ?? "";
    if (!at("_time") || !at("close")) continue;
    bars.push({
      date: toSessionDate(at("_time")),
      open: parseFloat(at("open")) || 0,
      high: parseFloat(at("high")) || 0,
      low: parseFloat(at("low")) || 0,
      close: parseFloat(at("close")) || 0,
      volume: parseInt(at("volume"), 10) || 0,
    });
  }
  return mergeDailyBars(bars);
}

/** Every stored daily bar for `symbol`, exactly as Historical's fetchDailyHistory queries them. */
export async function fetchInfluxCsv(symbol: string, envPath: string): Promise<string> {
  const { url, org, token } = await desktopConfig(envPath);
  if (!url || !org || !token) throw new Error("Influx URL, organisation or token is missing from the environment and .env; pass --bars <csv> to run offline");
  const endpoint = new URL("/api/v2/query", url);
  endpoint.searchParams.set("org", org);
  const query = `from(bucket: "uamy_stock")
  |> range(start: 1990-01-01T00:00:00Z)
  |> filter(fn: (r) => r._measurement == "stock_price" and r.symbol == "${symbol}")
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> sort(columns: ["_time"])`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Token ${token}`, "Content-Type": "application/vnd.flux", Accept: "application/csv" },
    body: query,
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`Influx returned ${response.status}; nothing was written`);
  return response.text();
}

/** Yahoo's split events, read with the request the desktop app sends. */
export async function fetchYahooSplits(symbol: string): Promise<SplitEvent[]> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1mo&range=max&events=split`;
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Yahoo returned ${response.status} for split events; pass --splits <json> to run offline`);
  const body = await response.json();
  const result = body?.chart?.result?.[0];
  if (!result) throw new Error("Yahoo split response has no result; nothing was written");
  const events = Object.values((result.events?.splits ?? {}) as Record<string, { date: number; numerator: number; denominator: number }>);
  return events
    .map(split => ({ date: toSessionDate(new Date(split.date * 1000).toISOString()), numerator: split.numerator, denominator: split.denominator }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
