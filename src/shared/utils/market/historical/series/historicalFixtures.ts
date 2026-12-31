import type { DailyBar } from "../historical";

export function bar(date: string, close: number, volume = 1_000_000): DailyBar {
  return { date, open: close, high: close, low: close, close, volume };
}
