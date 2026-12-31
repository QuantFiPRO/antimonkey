import type { SetupStudy } from "@/shared/utils/chart/indicators/setups/studyTypes";
import { MARKET_UP, MARKET_DOWN } from "@/shared/support/theme/market/marketColors";
import { LIQUIDITY_UPPER } from "../marks/setupStudies";

/** Event rows match the hovered bar exactly, so quiet bars cannot borrow a nearby signal. */
export function setupStudyRows(study: SetupStudy, time: number, price: number, format: (v: number) => string) {
  const rows: { color: string; name: string; value: string }[] = [];
  for (const signal of study.signals ?? []) {
    if (signal.time !== time) continue;
    rows.push({ color: signal.side === "bull" ? MARKET_UP : MARKET_DOWN,
      name: `SNIP ${signal.side === "bull" ? "bull" : "bear"}`, value: `${signal.reason} · ${signal.score.toFixed(1)}` });
  }
  for (const event of study.activity ?? []) {
    if (event.time !== time) continue;
    const multiple = `${event.strength.toFixed(1)}×`, bull = event.side === "bull";
    const description = {
      volume: ["SNIP volume", `${multiple} prior 20`],
      breakout: ["SNIP break", `20-bar ${bull ? "high" : "low"} · ${multiple}`],
      release: ["SNIP release", `${bull ? "Up" : "Down"} · ${multiple} volume`],
      rejection: ["SNIP rejection", `${bull ? "Lower" : "Upper"} wick · ${multiple}`],
    }[event.kind];
    rows.push({ color: bull ? MARKET_UP : "#fb7185", name: description[0], value: description[1] });
  }
  // Show at most the nearest zone on each side at this point in history.
  for (const side of ["bull", "bear"] as const) {
    const zone = (study.zones ?? []).filter(zone => zone.side === side && zone.confirmedAt <= time && time <= zone.end)
      .sort((a, b) => Math.abs(a.level - price) - Math.abs(b.level - price))[0];
    if (!zone) continue;
    const swept = zone.sweptAt !== undefined && zone.sweptAt <= time;
    rows.push({ color: side === "bull" ? MARKET_UP : LIQUIDITY_UPPER,
      name: `LIQ ${swept ? "swept" : side === "bull" ? "lower" : "upper"}`, value: format(zone.level) });
  }
  return rows;
}
