// SPDX-License-Identifier: MPL-2.0
// Cup & Handle — Montana Magnum Edition, inspired by fikira / @USAC_BULL.
import type { ChartOverlay } from "@/shared/components/charts/render/model/types";
import type { ChartBar } from "../../series/chartSeriesTiers";
import { bowlPrice, detectCupHandle } from "./cupHandle";

export const CUP_HANDLE_COLOR = "#00e5ff";
export const CUP_HANDLE_TITLE = "Cup & Handle — Montana Magnum Edition";

export function cupHandleOverlays(bars: readonly ChartBar[], formatValue: ChartOverlay["formatValue"]): ChartOverlay[] {
  const pattern = detectCupHandle(bars);
  if (!pattern) return [];
  const { bars: samples, left, bottom, right, handleLow, end, breakout, rim, depth } = pattern;
  const base = { sameScale: true, showFill: false, dashed: false, lineWidth: 2.5, formatValue,
    color: CUP_HANDLE_COLOR, hideTooltip: true };
  const cup = samples.slice(left, right + 1).map((bar, offset) => {
    const y = bowlPrice(left + offset, left, bottom, right, samples[left].high,
      samples[bottom].low, samples[right].high);
    return { x: bar.time, y: Math.max(samples[bottom].low, y - depth * .06) };
  });
  const handle = samples.slice(right, end + 1).map((bar, offset) => ({ x: bar.time,
    y: bowlPrice(right + offset, right, handleLow, end, samples[right].high,
      samples[handleLow].low, Math.min(rim, samples[end].close)) }));
  return [
    { ...base, data: cup, label: CUP_HANDLE_TITLE,
      band: { upper: cup.map(p => Math.min(rim, p.y + depth * .12)), color: "#00bcd426" } },
    { ...base, data: handle, label: "C&H Handle",
      band: { upper: handle.map(() => rim), color: "#00bcd422" } },
    { ...base, data: [{ x: samples[left].time, y: rim }, { x: samples[right].time, y: rim }],
      label: "C&H Rim", lineWidth: 1, dashed: true },
    { ...base, data: [{ x: samples[right].time, y: rim }, { x: samples[samples.length - 1].time, y: rim }],
      label: breakout === null ? "C&H Breakout level" : "C&H Breakout observed",
      hideTooltip: false, color: "#76ff03", lineWidth: 2, dashed: true },
  ];
}
