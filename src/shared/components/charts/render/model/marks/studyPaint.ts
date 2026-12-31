import type { SetupSide } from "@/shared/utils/chart/indicators/setups/studyTypes";
import { MARKET_UP, MARKET_DOWN } from "@/shared/support/theme/market/marketColors";

export const LIQUIDITY_UPPER = "#60a5fa";
export const SNIP_COMPRESSION = "#a5b4fc";
export interface StudyPainter {
  ctx: CanvasRenderingContext2D;
  x: (time: number) => number;
  toY: (price: number) => number;
  plot: { x: number; y: number; width: number; height: number };
  from: number;
}
export function studyColor(side: SetupSide, bright = false) {
  return side === "bull" ? MARKET_UP : bright ? "#fb7185" : MARKET_DOWN;
}
export function alpha(color: string, value: number) {
  return color + Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, "0");
}
export function fadingLine(p: StudyPainter, from: number, to: number, y: number, color: string, strength = .8, width = 1) {
  const gradient = p.ctx.createLinearGradient(from, 0, Math.max(from + .01, to), 0);
  gradient.addColorStop(0, alpha(color, 0)); gradient.addColorStop(.12, alpha(color, strength * .25));
  gradient.addColorStop(.65, alpha(color, strength * .7)); gradient.addColorStop(1, alpha(color, strength));
  p.ctx.strokeStyle = gradient; p.ctx.lineWidth = width;
  p.ctx.beginPath(); p.ctx.moveTo(from, y); p.ctx.lineTo(to, y); p.ctx.stroke();
}
