export const TICKER = "UAMY";
/**
 * One colour per chart series. The overlay draws in it and its toolbar
 * toggle's swatch fills with it, so the row of toggles doubles as the legend.
 */
export const SERIES_COLORS = {
  volume: "#6366f1",
  opex: "#a855f7",
  vwap: "#f59e0b",
  rsi: "#818cf8",
  bb: "#7c8a99",
  bbBasis: "#5c6770",
} as const;

export const formatPriceShort = (v: number) => `${v.toFixed(2)}`;
export const formatVolumeShort = (v: number) => {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return v.toFixed(0);
};
