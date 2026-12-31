import { MARKET_DOWN, MARKET_UP } from "./marketColors";

export type QuoteBadgeTone = "up" | "down" | "purple";
const QUOTE_BADGE_COLORS = {
  up: { text: MARKET_UP, border: "#154132", top: "#0d392a" },
  down: { text: MARKET_DOWN, border: "#481918", top: "#401110" },
  purple: { text: "#a855f7", border: "#39204c", top: "#30183f" },
};

/** Canvas counterpart of .quote-change-pill, in CSS pixels before export scaling. */
export function drawQuoteBadge(ctx: CanvasRenderingContext2D, text: string, x: number, centerY: number, tone: QuoteBadgeTone, scale = 1): number {
  ctx.save();
  ctx.font = `700 ${11 * scale}px 'Segoe UI', system-ui, sans-serif`;
  const width = Math.ceil(ctx.measureText(text).width) + 8 * scale;
  const height = 23 * scale;
  const top = centerY - height / 2;
  const fill = ctx.createLinearGradient(0, top, 0, top + height);
  fill.addColorStop(0, "#222325");
  fill.addColorStop(1 / 23, "#171719");
  fill.addColorStop(2 / 23, "#0e0f11");
  fill.addColorStop(1, "#050607");
  ctx.fillStyle = fill;
  ctx.fillRect(x, top, width, height);
  ctx.strokeStyle = QUOTE_BADGE_COLORS[tone].border;
  ctx.lineWidth = scale;
  ctx.strokeRect(x + scale / 2, top + scale / 2, width - scale, height - scale);
  ctx.strokeStyle = QUOTE_BADGE_COLORS[tone].top;
  ctx.beginPath();
  ctx.moveTo(x, top + scale / 2);
  ctx.lineTo(x + width, top + scale / 2);
  ctx.stroke();
  ctx.fillStyle = QUOTE_BADGE_COLORS[tone].text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + width / 2, centerY + 0.5 * scale);
  ctx.restore();
  return width;
}
