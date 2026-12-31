import { useEffect, useState } from "react";
import type { ChartPriceStyle } from "./chartPriceStyle";

export const CHART_PRICE_STYLE_KEY = "antimonkey:chart-price-style";
export function savedChartPriceStyle(value: string | null): ChartPriceStyle {
  return value === "line" || value === "candles" ? value : "gradient";
}
export function useChartPriceStyle() {
  const [style, setStyle] = useState<ChartPriceStyle>(() => {
    try { return savedChartPriceStyle(localStorage.getItem(CHART_PRICE_STYLE_KEY)); }
    catch { return "gradient"; }
  });
  useEffect(() => {
    try { localStorage.setItem(CHART_PRICE_STYLE_KEY, style); } catch { /* Expected fallback: Keep the selected style for this session when localStorage is disabled. */ }
  }, [style]);
  return [style, setStyle] as const;
}
