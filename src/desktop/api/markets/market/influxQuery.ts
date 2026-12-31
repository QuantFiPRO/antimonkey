import { invoke } from "@tauri-apps/api/core";
import type { TimeRange } from "../../../../shared/support/model/types";

export const INFLUX_BUCKET = "uamy_stock";

export function getFluxRange(range: TimeRange): string {
  switch (range) {
    case "1D":
      return "-1d";
    case "1W":
      return "-7d";
    case "1M":
      return "-30d";
    case "3M":
      return "-90d";
    case "6M":
      return "-180d";
    case "9M":
      return "-270d";
    case "1Y":
      return "-365d";
    case "2Y":
      return "-730d";
    case "3Y":
      return "-1095d";
    case "5Y":
      return "-1825d";
    case "10Y":
      return "-3650d";
    case "15Y":
      return "-5475d";
    case "MAX":
      return "-100y";
  }
}

export function queryInflux(query: string): Promise<string> {
  return invoke<string>("query_influx_csv", { query }).catch((error: unknown) => {
    throw new Error(String(error));
  });
}

export function parseCSV(csv: string): Record<string, string>[] {
  // InfluxDB CSV format (no annotation rows from raw endpoint):
  // Header:  ,result,table,_start,_stop,_time,_measurement,symbol,close,high,low,open,volume
  // Data:    ,_result,0,...,2026-02-03T05:00:00Z,stock_price,UAMY,9.65,9.66,8.13,8.2,24665000
  // Note: lines use \r\n from the API
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  const results: Record<string, string>[] = [];
  let headers: string[] = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const trimmed = lines[lineIdx].trim();
    if (!trimmed) {
      headers = [];
      continue;
    }

    // Skip annotation rows starting with #
    if (trimmed.startsWith("#")) continue;

    const values = trimmed.split(",");

    // Header row: first line that contains column names
    // e.g.: ",result,table,_start,_stop,_time,..."
    if (
      headers.length === 0 &&
      trimmed.includes("result") &&
      trimmed.includes("table") &&
      trimmed.includes("_time")
    ) {
      headers = values.map((h) => h.trim());
      continue;
    }

    // Data rows - need headers to be set first
    if (headers.length === 0) continue;

    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = values[i]?.trim() ?? "";
    });
    results.push(row);
  }

  return results;
}

export interface ShortInterestPoint {
  time: string;
  shortVolume: number;
  shortExemptVolume: number;
  totalVolume: number;
  shortVolumeRatio: number;
}
