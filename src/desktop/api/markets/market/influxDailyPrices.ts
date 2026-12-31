import type { DailyPrice,OHLCVPoint } from "../../../../shared/support/model/types";
import { INFLUX_BUCKET,queryInflux,parseCSV } from "./influxQuery";

/** Fetch daily close + pct_change for the entire history (for calendar) */
export async function fetchDailyPrices(
  symbol: string
): Promise<DailyPrice[]> {
  const query = `from(bucket: "${INFLUX_BUCKET}")
  |> range(start: -1200d)
  |> filter(fn: (r) => r._measurement == "stock_price" and r.symbol == "${symbol}")
  |> filter(fn: (r) => r._field == "close")
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> sort(columns: ["_time"])`;

  try {
    const csv = await queryInflux(query);
    const rows = parseCSV(csv);
    const prices: DailyPrice[] = [];
    for (const r of rows) {
      if (!r["_time"] || !r["close"]) continue;
      prices.push({
        // Parse date directly from ISO string to avoid timezone shifting
        // InfluxDB returns e.g. "2026-02-10T05:00:00Z"
        date: r["_time"].substring(0, 10),
        close: parseFloat(r["close"]) || 0,
        pctChange: 0, // computed below from consecutive closes
      });
    }

    // Compute pct_change client-side — never depends on DB field
    for (let i = 1; i < prices.length; i++) {
      if (prices[i - 1].close > 0) {
        prices[i].pctChange =
          ((prices[i].close - prices[i - 1].close) / prices[i - 1].close) * 100;
      }
    }

    return prices;
  } catch (err) {
    // Expected fallback: Leave the optional price overlay empty and log the provider error.
    console.error("[InfluxDB] fetchDailyPrices error:", err);
    return [];
  }
}

/**
 * Full daily OHLCV history for a symbol — every bar the bucket holds.
 *
 * `uamy_stock` has infinite retention, so the open-ended range is the whole
 * series (UAMY: 2000-02-24 onward). Timestamps are converted to ET session dates
 * by the caller via `toSessionDate`.
 */
export async function fetchDailyHistory(symbol: string): Promise<OHLCVPoint[]> {
  const query = `from(bucket: "${INFLUX_BUCKET}")
  |> range(start: 1990-01-01T00:00:00Z)
  |> filter(fn: (r) => r._measurement == "stock_price" and r.symbol == "${symbol}")
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> sort(columns: ["_time"])`;

  try {
    const csv = await queryInflux(query);
    const rows = parseCSV(csv);

    const prices: OHLCVPoint[] = [];
    for (const r of rows) {
      if (!r["_time"] || !r["close"]) continue;
      prices.push({
        time: r["_time"],
        open: parseFloat(r["open"]) || 0,
        high: parseFloat(r["high"]) || 0,
        low: parseFloat(r["low"]) || 0,
        close: parseFloat(r["close"]) || 0,
        volume: parseInt(r["volume"]) || 0,
      });
    }
    return prices;
  } catch (err) {
    // Expected fallback: Leave the daily refresh empty and log the provider error so the chart can keep its cached history.
    console.error("[InfluxDB] fetchDailyHistory error:", err);
    return [];
  }
}
