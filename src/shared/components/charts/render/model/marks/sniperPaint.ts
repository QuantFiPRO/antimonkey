import type { SetupActivity, SetupStudy } from "@/shared/utils/chart/indicators/setups/studyTypes";
import { alpha, fadingLine, SNIP_COMPRESSION, studyColor, type StudyPainter } from "./studyPaint";

const NEUTRAL = "#8b8b8b";
const SURFACE = "#0a0a0a";

/** SNIP v8 background: a quiet hairline ribbon, flat compression wash and faint levels. */
export function drawSniperBackground(p: StudyPainter, study: SetupStudy) {
  const { ctx, x, toY } = p;
  const ribbon = (study.ribbon ?? []).filter((point, i, all) => i === 0 || i === all.length - 1
    || Math.floor(x(point.time)) !== Math.floor(x(all[i - 1].time)));
  ctx.setLineDash([]);
  for (const run of study.compressions ?? []) {
    const left = x(Math.max(p.from, run.start)), right = x(run.end), top = toY(run.upper), bottom = toY(run.lower);
    if (right < left) continue;
    ctx.fillStyle = alpha(SNIP_COMPRESSION, .045); ctx.fillRect(left, top, right - left, bottom - top);
    ctx.strokeStyle = alpha(SNIP_COMPRESSION, .16); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(right, top); ctx.moveTo(left, bottom); ctx.lineTo(right, bottom); ctx.stroke();
  }
  const levelSlots = new Map<string, NonNullable<SetupStudy["levels"]>[number]>();
  for (const level of study.levels ?? []) levelSlots.set(`${level.side}:${Math.floor(x(level.start) / 24)}`, level);
  for (const level of levelSlots.values()) {
    const left = x(Math.max(p.from, level.start)), right = x(level.end);
    if (right >= left) fadingLine(p, left, right, toY(level.price), studyColor(level.side, true), .3, 1);
  }
  for (let i = 1; i < ribbon.length; i++) {
    const a = ribbon[i - 1], b = ribbon[i], color = b.trend === 0 ? NEUTRAL : studyColor(b.trend > 0 ? "bull" : "bear");
    ctx.beginPath(); ctx.moveTo(x(a.time), toY(a.fast)); ctx.lineTo(x(b.time), toY(b.fast));
    ctx.lineTo(x(b.time), toY(b.slow)); ctx.lineTo(x(a.time), toY(a.slow)); ctx.closePath();
    ctx.fillStyle = alpha(color, b.trend === 0 ? .03 : .07); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x(a.time), toY(a.mid)); ctx.lineTo(x(b.time), toY(b.mid));
    ctx.strokeStyle = alpha(color, b.trend === 0 ? .3 : .5); ctx.lineWidth = 1; ctx.stroke();
  }
}

/** One mark per screen slot; calculation events and exact hover evidence remain intact. */
function visibleActivity(events: readonly SetupActivity[], x: StudyPainter["x"]) {
  const slots = new Map<number, SetupActivity>();
  const priority = (e: SetupActivity) => (e.kind === "volume" ? 0 : e.kind === "rejection" ? 1 : 2) + Math.min(5, e.strength) / 5;
  for (const event of events) {
    const key = Math.floor(x(event.time) / 24), prior = slots.get(key);
    if (!prior || priority(event) > priority(prior)) slots.set(key, event);
  }
  return [...slots.values()];
}

export function drawSniperForeground(p: StudyPainter, study: SetupStudy) {
  const { ctx, x, toY, plot } = p;
  ctx.setLineDash([]);
  for (const event of visibleActivity(study.activity ?? [], x)) {
    const px = x(event.time), py = toY(event.price), color = studyColor(event.side, true);
    if (event.kind === "volume") {
      ctx.beginPath(); ctx.arc(px, py, 2.75, 0, Math.PI * 2);
      ctx.fillStyle = SURFACE; ctx.fill(); ctx.strokeStyle = alpha(color, .55); ctx.lineWidth = 1; ctx.stroke();
    } else if (event.kind === "rejection") {
      const direction = event.side === "bull" ? 1 : -1, y = py + direction * 7;
      ctx.beginPath(); ctx.moveTo(px - 2.5, y + direction * 1.5); ctx.lineTo(px, y - direction * 1.5); ctx.lineTo(px + 2.5, y + direction * 1.5);
      ctx.strokeStyle = alpha(color, .7); ctx.lineWidth = 1.25; ctx.stroke();
    } else {
      const size = 3;
      ctx.beginPath(); ctx.moveTo(px, py - size); ctx.lineTo(px + size, py); ctx.lineTo(px, py + size); ctx.lineTo(px - size, py); ctx.closePath();
      ctx.fillStyle = event.kind === "release" ? alpha(color, .85) : SURFACE; ctx.fill();
      ctx.strokeStyle = alpha(color, .85); ctx.lineWidth = 1; ctx.stroke();
    }
  }
  for (const signal of study.signals ?? []) {
    const px = x(signal.time), direction = signal.side === "bull" ? 1 : -1;
    const py = Math.max(plot.y + 7, Math.min(plot.y + plot.height - 7, toY(signal.price) + direction * 11));
    ctx.beginPath(); ctx.moveTo(px, py - direction * 4.5); ctx.lineTo(px - 4, py + direction * 2.5);
    ctx.lineTo(px + 4, py + direction * 2.5); ctx.closePath();
    ctx.lineJoin = "round"; ctx.strokeStyle = SURFACE; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = studyColor(signal.side, true); ctx.fill();
  }
}
