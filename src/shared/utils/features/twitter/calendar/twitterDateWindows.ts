import type { DayStats } from "./twitterDayMetrics";

// ─── date keys ───────────────────────────────────────────────────────────────

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function dateKeyOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" + n days (calendar arithmetic; noon anchor sidesteps DST). */
export function shiftKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 12);
  dt.setDate(dt.getDate() + days);
  return dateKeyOf(dt);
}

/** Every key from start to end inclusive; empty when start is after end. */
export function keysBetween(startKey: string, endKey: string): string[] {
  const out: string[] = [];
  if (startKey > endKey) return out;
  let k = startKey;
  // Hard stop keeps a bad input from spinning forever (≈ 30 years).
  for (let i = 0; i < 11_000 && k <= endKey; i++) {
    out.push(k);
    k = shiftKey(k, 1);
  }
  return out;
}

export type ChartRange = "30D" | "90D" | "6M" | "1Y" | "ALL";
export const CHART_RANGES: ChartRange[] = ["30D", "90D", "6M", "1Y", "ALL"];

export function rangeStart(endKey: string, range: ChartRange, firstKey: string): string {
  let start: string;
  switch (range) {
    case "30D":
      start = shiftKey(endKey, -29);
      break;
    case "90D":
      start = shiftKey(endKey, -89);
      break;
    case "6M": {
      const [y, m, d] = endKey.split("-").map(Number);
      start = dateKeyOf(new Date(y, m - 7, d, 12));
      break;
    }
    case "1Y": {
      const [y, m, d] = endKey.split("-").map(Number);
      start = dateKeyOf(new Date(y - 1, m - 1, d, 12));
      break;
    }
    default:
      start = firstKey;
  }
  return start < firstKey ? firstKey : start;
}

/** Active days inside [startKey, endKey], chronological. */
export function daysInRange(dayMap: Map<string, DayStats>, startKey: string, endKey: string): DayStats[] {
  const out: DayStats[] = [];
  for (const [key, day] of dayMap) {
    if (key >= startKey && key <= endKey && day.count > 0) out.push(day);
  }
  return out.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}
