import { linearPriceAxis,logPriceAxis } from "../../../../../utils/chart/axis/chartAxis";
import type { ChartOverlay } from "../types";

export function drawPriceGuide(
  ctx: CanvasRenderingContext2D,
  pixelY: number,
  label: string,
  left: number,
  right: number,
  color: string,
  scale: number,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = scale > 1 ? 2 : 1;
  ctx.setLineDash(scale > 1 ? [12, 8] : [6, 4]);
  ctx.beginPath();
  ctx.moveTo(left, pixelY);
  ctx.lineTo(right, pixelY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.font = `${9 * (scale > 1 ? scale : 1)}px 'Segoe UI', system-ui, sans-serif`;
  ctx.textAlign = "right";
  ctx.fillText(label, right - (scale > 1 ? 8 : 4), pixelY - (scale > 1 ? 10 : 5));
}

/** Compute nice round Y-axis bounds and step size for a given data range.
 *  Returns { niceMin, niceMax, step, steps } where niceMin <= dataMin and niceMax >= dataMax,
 *  with values rounded to human-friendly numbers (multiples of 1, 1.5, 2, 2.5, 5 × 10^n).
 *  Uses tighter multipliers for closer-fitting bounds. */
export function niceScale(
  dataMin: number,
  dataMax: number,
  targetSteps = 5,
  stepUnit?: number,
): { niceMin: number; niceMax: number; step: number; steps: number } {
  const range = dataMax - dataMin || 1;
  const roughStep = range / targetSteps;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  // Tighter multipliers: 1, 1.5, 2, 2.5, 5
  let niceStep: number;
  if (norm <= 1) niceStep = 1 * mag;
  else if (norm <= 1.5) niceStep = 1.5 * mag;
  else if (norm <= 2) niceStep = 2 * mag;
  else if (norm <= 2.5) niceStep = 2.5 * mag;
  else if (norm <= 5) niceStep = 5 * mag;
  else niceStep = 10 * mag;

  if (stepUnit != null && Number.isFinite(stepUnit) && stepUnit > 0) {
    niceStep = Math.ceil(niceStep / stepUnit) * stepUnit;
  }

  const niceMin = Math.floor(dataMin / niceStep) * niceStep;
  const niceMax = Math.ceil(dataMax / niceStep) * niceStep;
  const steps = Math.round((niceMax - niceMin) / niceStep);

  return { niceMin, niceMax, step: niceStep, steps: Math.max(steps, 1) };
}

/** The left price axis as drawn: its domain, its tick values and, on a log axis, the log mapping. */
export interface PriceScale {
  yMin: number;
  yMax: number;
  ticks: number[];
  /** Smallest gap between neighbouring ticks; the label formatter reads its decimals from it. */
  step: number;
  useLog: boolean;
  logMin: number;
  logRange: number;
}

/**
 * Lines and candles get a domain that hugs the data with round ticks inside
 * it; bars keep their zero baseline; an explicit domain wins over both.
 */
export function resolvePriceScale(
  values: number[],
  { yDomain, style, logScale, tickTarget, tickUnit }: {
    yDomain?: [number, number];
    style: "line" | "bars";
    logScale?: boolean;
    tickTarget?: number;
    tickUnit?: number;
  },
): PriceScale {
  const rawMin = yDomain ? yDomain[0] : style === "bars" ? 0 : Math.min(...values);
  const rawMax = yDomain ? yDomain[1] : Math.max(...values);
  if (logScale && rawMin > 0) {
    // Pad 5% in log space so the line never rides the plot's edge.
    const logPad = (Math.log(rawMax) - Math.log(rawMin) || 1) * 0.05;
    const logMin = Math.log(rawMin) - logPad;
    const logRange = Math.log(rawMax) + logPad - logMin || 1;
    const axis = logPriceAxis(Math.exp(logMin), Math.exp(logMin + logRange), tickTarget ?? 5);
    return { yMin: axis.min, yMax: axis.max, ticks: axis.ticks, step: axis.step, useLog: true, logMin, logRange };
  }
  if (yDomain) {
    const steps = tickTarget ?? 4;
    const step = (yDomain[1] - yDomain[0]) / steps;
    const ticks = Array.from({ length: steps + 1 }, (_, index) => yDomain[0] + step * index);
    return { yMin: yDomain[0], yMax: yDomain[1], ticks, step, useLog: false, logMin: 0, logRange: 1 };
  }
  if (style === "bars") {
    const { niceMin, niceMax, step, steps } = niceScale(rawMin, rawMax, tickTarget ?? 4, tickUnit);
    const ticks = Array.from({ length: steps + 1 }, (_, index) => niceMin + step * index);
    return { yMin: niceMin, yMax: niceMax, ticks, step, useLog: false, logMin: 0, logRange: 1 };
  }
  const axis = linearPriceAxis(rawMin, rawMax, { target: tickTarget ?? 5, minStep: tickUnit });
  return { yMin: axis.min, yMax: axis.max, ticks: axis.ticks, step: axis.step, useLog: false, logMin: 0, logRange: 1 };
}

/** What the export paints differently from the live chart. */
interface OverlayAxisGroup {
  key: string;
  overlays: ChartOverlay[];
  label: string;
  color: string;
  formatValue: (v: number) => string;
  tickUnit?: number;
}

export interface OverlayAxisScale extends OverlayAxisGroup {
  niceMin: number;
  niceMax: number;
  step: number;
  steps: number;
}

export function resolveOverlayAxisGroups(overlays: ChartOverlay[]): {
  groups: OverlayAxisGroup[];
  groupByOverlay: Map<ChartOverlay, OverlayAxisGroup>;
} {
  const grouped = new Map<string, ChartOverlay[]>();
  const groupKeyByOverlay = new Map<ChartOverlay, string>();

  overlays.forEach((overlay, index) => {
    if (overlay.sameScale) return;
    const explicitGroup = overlay.axisGroup?.trim();
    const key = explicitGroup ? `group:${explicitGroup}` : `overlay:${index}`;
    const members = grouped.get(key);
    if (members) members.push(overlay);
    else grouped.set(key, [overlay]);
    groupKeyByOverlay.set(overlay, key);
  });

  const groups = Array.from(grouped, ([key, members]) => {
    const representative = members.find((member) => member.axisLabel) ?? members[0];
    const tickUnits = members
      .map((member) => member.axisTickUnit)
      .filter((unit): unit is number => unit != null && Number.isFinite(unit) && unit > 0);
    return {
      key,
      overlays: members,
      label: representative.axisLabel ?? representative.label,
      color: representative.color,
      formatValue: representative.formatAxisValue ?? representative.formatValue,
      tickUnit: tickUnits.length > 0 ? Math.max(...tickUnits) : undefined,
    } satisfies OverlayAxisGroup;
  });

  const groupByKey = new Map(groups.map((group) => [group.key, group]));
  const groupByOverlay = new Map<ChartOverlay, OverlayAxisGroup>();
  groupKeyByOverlay.forEach((key, overlay) => {
    const group = groupByKey.get(key);
    if (group) groupByOverlay.set(overlay, group);
  });

  return { groups, groupByOverlay };
}

export function resolveOverlayAxisScales(groups: OverlayAxisGroup[]): OverlayAxisScale[] {
  return groups.map((group) => {
    const domain = group.overlays.find((overlay) => overlay.domain)?.domain;
    const values: number[] = [];
    for (const overlay of group.overlays) {
      for (const point of overlay.data) {
        if (Number.isFinite(point.y)) values.push(point.y);
      }
    }
    const dataMin = domain ? domain[0] : Math.min(...values);
    const dataMax = domain ? domain[1] : Math.max(...values);
    const scale = niceScale(
      Number.isFinite(dataMin) ? dataMin : 0,
      Number.isFinite(dataMax) ? dataMax : 1,
      4,
      group.tickUnit,
    );
    if (domain) {
      return { ...group, ...scale, niceMin: domain[0], niceMax: domain[1] };
    }
    return { ...group, ...scale };
  });
}

/** Series that get a compact strip under the price rather than a share of the plot. */
