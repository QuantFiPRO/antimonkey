import type { IncomeMetricKey } from "../../../../shared/utils/market/financials/financials";
import { buildAnnualRecord, buildQuarterlySeries, formatBookValue, interimShortLabel } from "../../../edition/content/content";
import { measureText } from "../../typeset";
import { hairline, text } from "../../svg";
import { TYPE } from "../../theme";
import { CONTENT_START, titleBlock, type PageContext } from "../common";

/** Round axis steps of 1, 2, 2.5 or 5 × 10ⁿ; zero is always a gridline. */
export function niceTicks(minimum: number, maximum: number, target = 4) {
  const low = Math.min(0, minimum), high = Math.max(0, maximum);
  const raw = Math.max(1e-9, (high - low) / target);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= raw) ?? 10 * power;
  const first = Math.floor(low / step) * step, last = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= last + step / 2; value += step) ticks.push(Math.abs(value) < step / 1e6 ? 0 : value);
  return { ticks, low: first, high: last, step };
}

const axisValue = (value: number, step: number) => `${value < 0 ? "−" : ""}${Math.abs(value / 1e6).toFixed(step / 1e6 < 1 ? 1 : 0)}`;

interface Box { x0: number; x1: number; y0: number; y1: number }
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 + 12 && b.x0 < a.x1 + 12 && a.y0 < b.y1 + 8 && b.y0 < a.y1 + 8;

/**
 * Places an exact value at its bar: outside the bar end when there is room,
 * inside a long bar in paper colour, otherwise beside a short bar. A label
 * that would collide with one already placed is not printed; exact values are
 * always on the facing record page.
 */
function barValueLabel(context: PageContext, placed: Box[], bar: { center: number; width: number; top: number; bottom: number; value: number }, limits: { top: number; bottom: number; right: number }, size: number, strong: boolean, bars: readonly Box[] = [], format: (value: number) => string = (value) => formatBookValue(value)) {
  const { p } = context;
  const value = format(bar.value);
  const width = measureText(value, size, "sansBold");
  const height = bar.bottom - bar.top;
  const candidates: Array<{ x: number; y: number; anchor: "middle" | "end" | "start"; fill: string }> = [];
  const ink = strong ? p.ink : p.ink2;
  if (bar.value >= 0) {
    if (bar.top - 24 - size > limits.top) candidates.push({ x: bar.center, y: bar.top - 24, anchor: "middle", fill: ink });
    // Flush with the bar's outer edge, for the last bar at the plot's end.
    if (bar.top - 24 - size > limits.top) candidates.push({ x: bar.center + bar.width / 2, y: bar.top - 24, anchor: "end", fill: ink });
    // Across the zero line from the bar, where the axis leaves room.
    if (bar.bottom + size + 4 < limits.bottom) candidates.push({ x: bar.center, y: bar.bottom + size + 4, anchor: "middle", fill: ink });
    if (height > size * 1.9 && width < bar.width * 1.9) candidates.push({ x: bar.center, y: bar.top + size + 14, anchor: "middle", fill: p.paper });
  } else {
    if (bar.bottom + size + 4 < limits.bottom) candidates.push({ x: bar.center, y: bar.bottom + size + 4, anchor: "middle", fill: ink });
    if (bar.bottom + size + 4 < limits.bottom) candidates.push({ x: bar.center + bar.width / 2, y: bar.bottom + size + 4, anchor: "end", fill: ink });
    if (bar.top - 22 - size > limits.top) candidates.push({ x: bar.center, y: bar.top - 22, anchor: "middle", fill: ink });
    if (height > size * 1.9 && width < bar.width * 1.9) candidates.push({ x: bar.center, y: bar.bottom - 22, anchor: "middle", fill: p.paper });
  }
  // Beside the bar: to its right first (the plot keeps room after the latest bar), then its left.
  candidates.push({ x: bar.center + bar.width / 2 + 14, y: bar.value >= 0 ? bar.top + size * .8 : bar.bottom - 10, anchor: "start", fill: strong ? p.ink : p.ink2 });
  candidates.push({ x: bar.center - bar.width / 2 - 14, y: bar.value >= 0 ? bar.top + size * .8 : bar.bottom - 10, anchor: "end", fill: strong ? p.ink : p.ink2 });
  for (const candidate of candidates) {
    const x0 = candidate.anchor === "middle" ? candidate.x - width / 2 : candidate.anchor === "end" ? candidate.x - width : candidate.x;
    const box = { x0, x1: x0 + width, y0: candidate.y - size * .78, y1: candidate.y + size * .1 };
    const self = { x0: bar.center - bar.width / 2, x1: bar.center + bar.width / 2, y0: bar.top, y1: bar.bottom };
    // A label never sits on another bar or another label.
    const onBar = bars.some((other) => other.x0 !== self.x0 && box.x0 < other.x1 && other.x0 < box.x1 && box.y0 < other.y1 && other.y0 < box.y1);
    if (box.x1 > limits.right + 30 || onBar || placed.some((other) => overlaps(box, other))) continue;
    placed.push(box);
    return text(value, candidate.x, candidate.y, size, { face: "sansBold", fill: candidate.fill, anchor: candidate.anchor, attributes: 'data-role="value-label"' });
  }
  return "";
}

export interface QuarterBar { year: number; quarter: number; value: number | null }

export interface QuarterlyPanelOptions {
  top: number; height: number; title: string; bars: readonly QuarterBar[]; positive: string; negative: string; strong: string;
  /** Printed value of a bar and an axis tick; USD millions unless given. */
  format?: (value: number) => string;
  axis?: (value: number, step: number) => string;
  /** Bars that carry their value, in priority order; latest and extremes by default. */
  labelled?: readonly number[];
  /** Bars drawn in the strong ink besides the latest. */
  emphasis?: readonly number[];
  ticks?: number;
}

/**
 * All reported quarters in one panel, grouped under fiscal years. The latest
 * quarter and the extremes carry values; every exact figure faces this page.
 */
export function quarterlyPanel(context: PageContext, options: QuarterlyPanelOptions) {
  const { column, p } = context;
  // Room after the latest quarter so its value always prints beside it.
  const plotLeft = column.left + 170, plotRight = column.right - 200, plotTop = options.top + 140, plotBottom = options.top + options.height;
  const values = options.bars.map((bar) => bar.value).filter((value): value is number => value !== null);
  const scale = niceTicks(Math.min(0, ...values), Math.max(0, ...values), options.ticks);
  const y = (value: number) => plotBottom - (value - scale.low) / (scale.high - scale.low) * (plotBottom - plotTop);
  const axis = options.axis ?? axisValue;
  let svg = text(options.title, column.left - 3, options.top, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  for (const tick of scale.ticks) {
    svg += hairline(plotLeft, y(tick), plotRight, p.rule, tick === 0 ? 3 : 1.3, tick === 0 ? .85 : .2);
    svg += text(axis(tick, scale.step), plotLeft - 30, y(tick) + 21, TYPE.axis, { face: "sans", fill: p.ink2, anchor: "end" });
  }
  const slot = (plotRight - plotLeft) / options.bars.length, width = slot * .64;
  const latest = options.bars.length - 1;
  const indexed = options.bars.map((bar, index) => ({ ...bar, index })).filter((bar): bar is QuarterBar & { index: number; value: number } => bar.value !== null);
  const highest = indexed.reduce((best, bar) => bar.value > best.value ? bar : best, indexed[0]);
  const lowest = indexed.reduce((best, bar) => bar.value < best.value ? bar : best, indexed[0]);
  const geometry = options.bars.map((bar, index) => {
    const center = plotLeft + slot * (index + .5);
    if (bar.value === null) return null;
    const top = Math.min(y(0), y(bar.value)), bottom = Math.max(y(0), y(bar.value));
    return { center, top, bottom: Math.max(bottom, top + 2), value: bar.value, index };
  });
  geometry.forEach((bar, index) => {
    if (!bar) { svg += text("·", plotLeft + slot * (index + .5), y(0) - 12, 60, { face: "sans", fill: p.ink3, anchor: "middle" }); return; }
    const fill = index === latest || options.emphasis?.includes(index) ? options.strong : bar.value < 0 ? options.negative : options.positive;
    svg += `<rect x="${(bar.center - width / 2).toFixed(1)}" y="${bar.top.toFixed(1)}" width="${width.toFixed(1)}" height="${(bar.bottom - bar.top).toFixed(1)}" fill="${fill}" data-quarter="${options.bars[index].year}-Q${options.bars[index].quarter}"/>`;
  });
  // Latest first, so it always wins a collision; then the meaningful extremes.
  const placed: Box[] = [];
  const barBoxes: Box[] = geometry.flatMap((bar) => bar ? [{ x0: bar.center - width / 2, x1: bar.center + width / 2, y0: bar.top, y1: bar.bottom }] : []);
  const order = (options.labelled ?? [latest, highest && highest.value > 0 ? highest.index : -1, lowest && lowest.value < 0 ? lowest.index : -1]).filter((index, position, all) => index >= 0 && all.indexOf(index) === position);
  for (const index of order) {
    const bar = geometry[index];
    if (bar) svg += barValueLabel(context, placed, { ...bar, width }, { top: plotTop - 120, bottom: plotBottom - 6, right: column.right - 30 }, TYPE.dataLabel, index === latest || !!options.emphasis?.includes(index), barBoxes, options.format);
  }
  const years = [...new Set(options.bars.map((bar) => bar.year))];
  years.forEach((year) => {
    const indices = options.bars.map((bar, index) => bar.year === year ? index : -1).filter((index) => index >= 0);
    const start = plotLeft + slot * indices[0], end = plotLeft + slot * (indices[indices.length - 1] + 1);
    svg += `<path d="M${start.toFixed(1)} ${plotBottom + 16}V${plotBottom + 48}" stroke="${p.rule}" stroke-width="1.6" opacity=".45"/>`;
    svg += text(String(year), (start + end) / 2, plotBottom + 108, TYPE.axis, { face: "sans", fill: p.ink, anchor: "middle" });
    if (year === years[years.length - 1]) svg += `<path d="M${end.toFixed(1)} ${plotBottom + 16}V${plotBottom + 48}" stroke="${p.rule}" stroke-width="1.6" opacity=".45"/>`;
  });
  return svg;
}

function quarterlyChartPage(context: PageContext, config: { title: string; panels: Array<{ key: IncomeMetricKey; title: string; outflow?: boolean }> }) {
  const { p, options } = context;
  const series = buildQuarterlySeries(options.snapshot, config.panels.map((panel) => panel.key));
  let svg = titleBlock(context, config.title, "USD millions", { rule: true });
  config.panels.forEach((panel, index) => {
    svg += quarterlyPanel(context, {
      top: CONTENT_START + 140 + index * 1430, height: 1130, title: panel.title,
      bars: series.map((entry) => ({ year: entry.year, quarter: entry.quarter, value: entry.values[panel.key] })),
      positive: p.bar, negative: panel.outflow ? p.bar : p.loss, strong: p.ink,
    });
  });
  return svg;
}

export function incomeQuarterlyChart(context: PageContext) {
  return quarterlyChartPage(context, { title: "Quarterly Results", panels: [{ key: "rev", title: "Revenue" }, { key: "ni", title: "Net income (loss)" }] });
}

export function cashQuarterlyChart(context: PageContext) {
  return quarterlyChartPage(context, { title: "Quarterly Cash Flow", panels: [{ key: "ocf", title: "Operating cash flow" }, { key: "capex", title: "PP&E purchases", outflow: true }] });
}

interface AnnualBar { label: string; value: number | null; interim?: boolean }
/** One metric per panel; every bar carries its exact value. The interim bar stands apart. */
function annualPanel(context: PageContext, options: { top: number; height: number; title: string; bars: readonly AnnualBar[]; positive: string; negative: string }) {
  const { column, p } = context;
  const plotLeft = column.left + 160, plotRight = column.right, plotTop = options.top + 150, plotBottom = options.top + options.height;
  const values = options.bars.map((bar) => bar.value).filter((value): value is number => value !== null);
  const scale = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 3);
  const y = (value: number) => plotBottom - (value - scale.low) / (scale.high - scale.low) * (plotBottom - plotTop);
  let svg = text(options.title, column.left - 3, options.top, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  for (const tick of scale.ticks) {
    svg += hairline(plotLeft, y(tick), plotRight, p.rule, tick === 0 ? 3 : 1.3, tick === 0 ? .85 : .18);
    svg += text(axisValue(tick, scale.step), plotLeft - 28, y(tick) + 21, TYPE.axis, { face: "sans", fill: p.ink2, anchor: "end" });
  }
  const fiscal = options.bars.filter((bar) => !bar.interim);
  const slots = options.bars.length + (options.bars.length > fiscal.length ? .55 : 0);
  const slot = (plotRight - plotLeft) / slots, width = Math.min(190, slot * .62);
  const placed: Box[] = [];
  options.bars.forEach((bar, index) => {
    const offset = bar.interim ? index + .55 : index;
    const center = plotLeft + slot * (offset + .5);
    svg += text(bar.label, center, plotBottom + 88, TYPE.axis, { face: bar.interim ? "sansSemibold" : "sans", fill: p.ink, anchor: "middle" });
    if (bar.value === null) { svg += text("n/a", center, y(0) - 26, 56, { face: "sans", fill: p.ink3, anchor: "middle" }); return; }
    const top = Math.min(y(0), y(bar.value)), bottom = Math.max(y(0) + 0, y(bar.value), top + 2);
    const fill = bar.value < 0 ? options.negative : options.positive;
    svg += bar.interim
      ? `<rect x="${(center - width / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${(bottom - top).toFixed(1)}" fill="none" stroke="${fill}" stroke-width="7" stroke-dasharray="18 10"/>`
      : `<rect x="${(center - width / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${(bottom - top).toFixed(1)}" fill="${fill}"/>`;
    // Dashed interim bars are hollow: their labels never go inside.
    svg += barValueLabel(context, placed, { center, width: bar.interim ? 0 : width, top, bottom, value: bar.value }, { top: options.top + 40, bottom: plotBottom + 22, right: plotRight }, 60, true);
  });
  if (options.bars.length > fiscal.length) {
    const x = plotLeft + slot * (fiscal.length + .275);
    svg += `<path d="M${x.toFixed(1)} ${plotTop - 40}V${plotBottom + 36}" stroke="${p.rule}" stroke-width="1.6" stroke-dasharray="8 10" opacity=".55"/>`;
  }
  return svg;
}

function annualChartPage(context: PageContext, config: { title: string; panels: Array<{ key: IncomeMetricKey; title: string; outflow?: boolean }> }) {
  const { p, options } = context;
  const record = buildAnnualRecord(options.snapshot);
  let svg = titleBlock(context, config.title, "USD millions", { rule: true });
  const interimLabel = record.interim ? interimShortLabel(record.interim) : "";
  config.panels.forEach((panel, index) => {
    svg += annualPanel(context, {
      top: CONTENT_START + 140 + index * 1430, height: 1180, title: panel.title, positive: p.bar, negative: panel.outflow ? p.bar : p.loss,
      bars: [...record.fiscal.map((period) => ({ label: period.label, value: period.values[panel.key] })),
        ...(record.interim ? [{ label: interimLabel, value: record.interim.values[panel.key], interim: true }] : [])],
    });
  });
  return svg;
}

export function historicalScaleChart(context: PageContext) {
  return annualChartPage(context, { title: "Scale & Profitability", panels: [{ key: "rev", title: "Revenue" }, { key: "oi", title: "Operating income (loss)" }] });
}

export function historicalCashChart(context: PageContext) {
  return annualChartPage(context, { title: "Cash & Investment", panels: [{ key: "ocf", title: "Operating cash flow" }, { key: "capex", title: "PP&E purchases", outflow: true }] });
}
