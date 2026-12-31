import type { ChartBar } from "./chartSeries";

export const barAt = (time: number, close: number, volume = 1): ChartBar => ({
  time, open: close, high: close, low: close, close, volume,
});

export const bar = (time: string, close: number, volume = 1): ChartBar => barAt(Date.parse(time), close, volume);
