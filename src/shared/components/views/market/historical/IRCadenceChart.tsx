import type { IRCadencePoint, IRCadenceState } from "../../../../utils/market/sessions/ir/irCadence";
import { cadenceFraction } from "../../../../utils/market/sessions/ir/irCadenceDomain";
import { irCadenceTimestamp } from "../../../../utils/market/sessions/ir/irCadence";
import { buildMarketCoordinates } from "../../../../utils/chart/display/render/transition/chartTransition";
import { linearPriceAxis, type PriceAxis } from "../../../../utils/chart/axis/chartAxis";

/** Integrated canvas lane: the screen, loading frame and export use one painter. */
export interface IRCadenceView {
  points: IRCadencePoint[]; startKey: string; endKey: string;
  loading?: boolean; error?: string | null; onTitleClick?: () => void;
}
export const IR_CADENCE_HEIGHT = 156;
export const IR_STATE_COLORS: Record<IRCadenceState, string> = {
  QUIET: "#869aa8", WATCH: "#b5a77f", HOT: "#c49a6c", SATURATION: "#c17b7b",
};
export interface CadenceObservation { point: IRCadencePoint; coordinate: number }
const cadenceMetadata = new WeakMap<readonly CadenceObservation[], { axis: PriceAxis; gaps: Set<number> }>();
/** Integer posting counts with 8% headroom; thresholds never force the domain. */
export function cadenceAxis(peak: number): PriceAxis {
  return linearPriceAxis(0, Math.max(1, peak), { padding: 0.08, minStep: 1, target: 4, maxTicks: 5 });
}
/** Market-day centers anchor calendar data. Intervening days divide that gap;
 * weekend/holiday posts retain their dates rather than being snapped to Monday. */
export function cadenceObservations(view: IRCadenceView, price: readonly { x: number; y: number }[]): CadenceObservation[] {
  const market = buildMarketCoordinates(price);
  const grouped = new Map<string, { key: string; coordinate: number; count: number }>();
  for (const p of market) {
    const day = grouped.get(p.sessionKey);
    if (day) { day.count++; day.coordinate = Math.round(p.marketX - p.sessionFraction) + 0.5; }
    else grouped.set(p.sessionKey, { key: p.sessionKey, coordinate: p.marketX, count: 1 });
  }
  const sessions = [...grouped.values()];
  return view.points.filter(p => p.dateKey >= view.startKey && p.dateKey <= view.endKey).map(point => {
    let lo = 0, hi = sessions.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sessions[mid].key < point.dateKey) lo = mid + 1; else hi = mid; }
    const right = sessions[Math.min(lo, sessions.length - 1)], left = sessions[Math.max(0, lo - 1)];
    const coordinate = right?.key === point.dateKey ? right.coordinate
      : left && right && left.key !== right.key ? left.coordinate + cadenceFraction(point.dateKey, left.key, right.key) * (right.coordinate - left.coordinate)
      : right?.coordinate ?? cadenceFraction(point.dateKey, view.startKey, view.endKey);
    return { point, coordinate };
  });
}
export function drawIRCadenceChart(ctx: CanvasRenderingContext2D, view: IRCadenceView, observations: readonly CadenceObservation[],
  plot: { left: number; right: number; top: number; height: number }, toX: (coordinate: number) => number, hover: IRCadencePoint | null = null) {
  const { left, right, top, height } = plot;
  ctx.save(); ctx.lineWidth = 1; ctx.setLineDash([]);
  ctx.textAlign = "left"; ctx.fillStyle = "#c7c7c7"; ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("IR CADENCE", left + 6, top + 19);
  ctx.font = "10px 'Segoe UI', system-ui, sans-serif"; ctx.fillStyle = "#707070";
  if (right - left > 460) ctx.fillText("@NYSE_UAMY", left + 92, top + 19);
  const legend = right - left > 540 ? "7D posts   ◇ 3D streak   · Hot   │ Saturation" : "7D posts · streak / state in hover";
  ctx.textAlign = "right"; ctx.fillStyle = "#929292";
  if (right - left > 310) ctx.fillText(legend, right - 6, top + 19);
  const chartTop = top + 34, bottom = top + height - 10;
  if (view.loading || view.error || !observations.length) {
    ctx.textAlign = "left"; ctx.fillStyle = "#777777";
    const message = view.loading ? "Loading stored posting history…" : view.error ? "Posting history unavailable" : "No stored posting history in this range";
    ctx.fillText(message, left + 6, chartTop + 24, Math.max(1, right - left - 12));
    ctx.restore(); return;
  }
  let metadata = cadenceMetadata.get(observations);
  if (!metadata) {
    metadata = { axis: cadenceAxis(observations.reduce((peak, p) => Math.max(peak, p.point.posts7), 0)), gaps: new Set() };
    for (let i = 1; i < observations.length; i++) if (irCadenceTimestamp(observations[i].point.dateKey) - irCadenceTimestamp(observations[i - 1].point.dateKey) > 86_400_000 * 1.5) metadata.gaps.add(i);
    cadenceMetadata.set(observations, metadata);
  }
  const { max, ticks } = metadata.axis;
  const y = (value: number) => bottom - value / max * (bottom - chartTop);
  ctx.font = "10px 'Segoe UI', system-ui, sans-serif";
  for (const level of ticks) {
    ctx.strokeStyle = level === 0 ? "#282828" : "rgba(255,255,255,0.07)"; ctx.setLineDash(level === 0 ? [] : [2, 5]);
    ctx.beginPath(); ctx.moveTo(left, y(level)); ctx.lineTo(right, y(level)); ctx.stroke();
    ctx.fillStyle = "#777777"; ctx.textAlign = "right"; ctx.fillText(String(level), left - 8, y(level) + 3);
  }
  ctx.setLineDash([]); ctx.save(); ctx.beginPath(); ctx.rect(left - 5, chartTop - 5, right - left + 10, bottom - chartTop + 10); ctx.clip();
  let state: IRCadenceState | null = null;
  ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.lineCap = "round";
  for (let i = 1; i < observations.length; i++) {
    const prev = observations[i - 1], current = observations[i];
    if (metadata.gaps.has(i)) { if (state) ctx.stroke(); state = null; continue; }
    if (current.point.state !== state) {
      if (state) ctx.stroke(); state = current.point.state; ctx.strokeStyle = IR_STATE_COLORS[state];
      ctx.beginPath(); ctx.moveTo(toX(prev.coordinate), y(prev.point.posts7));
    }
    ctx.lineTo(toX(current.coordinate), y(current.point.posts7));
  }
  if (state) ctx.stroke();
  // Every sourced point gets a clear, dark-rimmed marker, including quiet days.
  // Batch by state so dense histories do not require a stroke per observation.
  ctx.lineWidth = 1.25; ctx.strokeStyle = "#080808";
  for (const markerState of Object.keys(IR_STATE_COLORS) as IRCadenceState[]) {
    ctx.beginPath();
    for (const { point, coordinate } of observations) if (point.state === markerState) {
      const x = toX(coordinate), py = y(point.posts7), radius = point === hover ? 4 : 2.75;
      ctx.moveTo(x + radius, py); ctx.arc(x, py, radius, 0, Math.PI * 2);
    }
    ctx.fillStyle = IR_STATE_COLORS[markerState]; ctx.fill(); ctx.stroke();
  }
  let lastMarker = -Infinity;
  for (const { point, coordinate } of observations) {
    const x = toX(coordinate), py = y(point.posts7);
    const event = point.threeDayStreak || point.hotStart || point.saturationStart;
    if (point === hover || (event && x - lastMarker > 7)) {
      ctx.fillStyle = IR_STATE_COLORS[point.state];
      if (point.threeDayStreak) { ctx.beginPath(); ctx.moveTo(x, bottom - 5); ctx.lineTo(x + 3, bottom - 2); ctx.lineTo(x, bottom + 1); ctx.lineTo(x - 3, bottom - 2); ctx.closePath(); ctx.fill(); }
      if (point.hotStart || point.saturationStart) { ctx.strokeStyle = IR_STATE_COLORS[point.state]; ctx.beginPath(); ctx.moveTo(x, py - 9); ctx.lineTo(x, py - (point.saturationStart ? 17 : 13)); ctx.stroke(); }
      lastMarker = x;
    }
  }
  ctx.restore(); ctx.restore();
}
export function cadenceTooltipRows(point: IRCadencePoint): Array<{ name: string; value: string; color: string }> {
  const color = IR_STATE_COLORS[point.state];
  return [
    { name: "7D posts", value: String(point.posts7), color },
    { name: "Active days / streak", value: `${point.activeDays7} / ${point.maxStreak7}D`, color },
    { name: "3D streak / new state", value: `${point.threeDayStreak ? "Yes" : "No"} / ${point.saturationStart ? "Saturation" : point.hotStart ? "Hot" : "—"}`, color },
    { name: "20DMA", value: point.above20Dma === null ? "Unavailable" : `${point.above20Dma ? "Above" : "Below"} · $${point.dma20!.toFixed(2)}`, color },
    { name: "Close / state", value: `${point.close == null ? "—" : "$" + point.close.toFixed(2)} · ${point.state}`, color },
  ];
}
