import type { TimeRange } from "../../../../shared/support/model/types";
import { type ShortInterestPoint,getFluxRange,INFLUX_BUCKET,queryInflux,parseCSV } from "./influxQuery";
import { desktopIntegrations } from "../../integrations";
import * as influxDaily from "./influxDailyPrices";
import { bundledDailyHistory, bundledDailyPrices } from "../../../shell/bundledMarketData";

// Shared with the public build, so they live in ../types; re-exported for the
// desktop modules that have always imported them from here.
export type { DailyPrice, TimeRange } from "../../../../shared/support/model/types";

export async function fetchShortInterest(
  symbol: string,
  range: TimeRange
): Promise<ShortInterestPoint[]> {
  if (!desktopIntegrations().influx) return [];
  const fluxRange = getFluxRange(range);

  const query = `from(bucket: "${INFLUX_BUCKET}")
  |> range(start: ${fluxRange})
  |> filter(fn: (r) => r._measurement == "short_interest")
  |> filter(fn: (r) => r.symbol == "${symbol}")
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> sort(columns: ["_time"])`;

  try {
    const csv = await queryInflux(query);
    const rows = parseCSV(csv);

    const raw: ShortInterestPoint[] = [];
    for (const r of rows) {
      if (!r["_time"] || !r["short_volume_ratio"]) continue;
      let ratio = parseFloat(r["short_volume_ratio"]) || 0;
      // Normalize: some entries store ratio as percentage (e.g. 42.5)
      // instead of decimal (e.g. 0.425). Ratios >1 are clearly percentages.
      if (ratio > 1) ratio = ratio / 100;
      raw.push({
        time: r["_time"],
        shortVolume: parseInt(r["short_volume"]) || 0,
        shortExemptVolume: parseInt(r["short_exempt_volume"]) || 0,
        totalVolume: parseInt(r["total_volume"]) || 0,
        shortVolumeRatio: ratio,
      });
    }

    // Deduplicate: keep only the last entry per calendar day (the corrected one)
    const byDay = new Map<string, ShortInterestPoint>();
    for (const p of raw) {
      const day = p.time.slice(0, 10);
      byDay.set(day, p);
    }
    return Array.from(byDay.values()).sort(
      (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()
    );
  } catch (err) {
    // Expected fallback: Omit the short-interest overlay and log the provider error.
    console.error("[InfluxDB] fetchShortInterest error:", err);
    return [];
  }
}

export { type ShortInterestPoint } from "./influxQuery";

/** Daily closes from your InfluxDB, or the bundled split-adjusted history without one. */
export const fetchDailyPrices = (symbol: string) =>
  desktopIntegrations().influx ? influxDaily.fetchDailyPrices(symbol) : bundledDailyPrices(symbol);
/**
 * Full daily history. The InfluxDB loader logs and returns [] when the server is
 * unreachable, which left date-linked pages (Transcripts, Leadership) with only
 * Yahoo's last five sessions; the bundled history covers that case. Its bars sit
 * on the same price basis as InfluxDB's (UAMY has no splits), so they mix safely.
 */
export async function fetchDailyHistory(symbol: string) {
  if (!desktopIntegrations().influx) return bundledDailyHistory(symbol);
  const live = await influxDaily.fetchDailyHistory(symbol);
  return live.length > 0 ? live : bundledDailyHistory(symbol);
}
