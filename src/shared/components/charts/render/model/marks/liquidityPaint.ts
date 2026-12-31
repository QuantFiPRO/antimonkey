import type { LiquidityZone } from "@/shared/utils/chart/indicators/setups/studyTypes";
import { MARKET_UP } from "@/shared/support/theme/market/marketColors";
import { alpha, fadingLine, LIQUIDITY_UPPER, type StudyPainter } from "./studyPaint";

/** Layered vertical density, a horizontal wash and a luminous hairline keep levels legible at any zoom. */
export function drawLiquidity(p: StudyPainter, zones: readonly LiquidityZone[], foreground: boolean) {
  const { ctx, x, toY } = p;
  for (const zone of zones) {
    const start = Math.max(p.from, zone.confirmedAt), end = zone.sweptAt ?? zone.end;
    if (end < start) continue;
    const left = x(start), right = x(end), level = toY(zone.level), consumed = zone.sweptAt !== undefined;
    const color = zone.side === "bull" ? MARKET_UP : LIQUIDITY_UPPER;
    const power = (.65 + .35 * Math.min(1, zone.strength / 12)) * (zone.major ? 1.2 : 1);
    const height = Math.max(2, Math.abs(toY(zone.upper) - toY(zone.lower)));
    const top = zone.side === "bull" ? level - height : level;
    if (foreground) {
      if (consumed) {
        ctx.beginPath(); ctx.arc(right, level, zone.major ? 7 : 5.5, 0, Math.PI * 2);
        ctx.fillStyle = alpha(color, .07); ctx.fill();
        ctx.beginPath(); ctx.arc(right, level, zone.major ? 3.8 : 3, 0, Math.PI * 2);
        ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.setLineDash([]); ctx.stroke();
        ctx.beginPath(); ctx.arc(right, level, 1, 0, Math.PI * 2); ctx.fillStyle = alpha(color, .85); ctx.fill();
      }
      continue;
    }
    if (right <= left) continue;
    ctx.save();
    const inner = zone.side === "bull" ? top : top + height;
    const density = ctx.createLinearGradient(0, level, 0, inner);
    const intensity = (consumed ? .07 : .26) * power;
    density.addColorStop(0, alpha(color, intensity)); density.addColorStop(.12, alpha(color, intensity * .65));
    density.addColorStop(.55, alpha(color, intensity * .24)); density.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = density; ctx.fillRect(left, top, right - left, height);
    const wash = ctx.createLinearGradient(left, 0, right, 0);
    wash.addColorStop(0, alpha(color, 0)); wash.addColorStop(.3, alpha(color, consumed ? .012 : .025));
    wash.addColorStop(1, alpha(color, consumed ? .025 : .075));
    ctx.fillStyle = wash; ctx.fillRect(left, top, right - left, height);
    ctx.setLineDash(consumed ? [2, 5] : []);
    // A broad, very faint edge supplies depth without a blurred/neon shadow.
    if (!consumed) fadingLine(p, left, right, level, color, .11 * power, zone.major ? 5 : 3);
    fadingLine(p, left, right, level, color, (consumed ? .32 : .9) * power, zone.major ? 1.5 : 1);
    ctx.setLineDash([]);
    if (!consumed) {
      fadingLine(p, left, right, inner, color, .1 * power, .5);
      ctx.strokeStyle = alpha(color, .85); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(right, level - 3); ctx.lineTo(right, level + 3); ctx.stroke();
    }
    ctx.restore();
  }
}
