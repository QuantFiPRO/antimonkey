import type { IncomeMetricKey } from "../../../../shared/utils/market/financials/financials";
import { buildAnnualRecord, buildQuarterlyMatrix, buildQuarterlySeries, formatBookValue, interimShortLabel, printedMark } from "../../../edition/content/content";
import { hairline, label, text } from "../../svg";
import { measureText } from "../../typeset";
import { TYPE, type Palette } from "../../theme";
import { niceTicks } from "../markets/charts";
import { CONTENT_START, evidenceLegend, titleBlock, type PageContext } from "../common";

const channels = (color: string) => [1, 3, 5].map((index) => parseInt(color.slice(index, index + 2), 16));
/** A step between two palette inks; t = 0 is the first. */
function mix(from: string, to: string, t: number) {
  const a = channels(from), b = channels(to);
  return `#${a.map((channel, index) => Math.round(channel + (b[index] - channel) * t).toString(16).padStart(2, "0")).join("")}`;
}
const lightness = (color: string) => { const [r, g, b] = channels(color); return (.2126 * r + .7152 * g + .0722 * b) / 255; };
/** One hue per sign: slate deepens with size, red with the size of a loss; zero is the paper tint. */
const shade = (p: Palette, value: number, extent: number) =>
  value === 0 ? p.tint : mix(p.tint, value < 0 ? p.lossStrong : p.barStrong, .14 + .86 * Math.min(1, Math.abs(value) / extent));
const signedAxis = (value: number) => `${value < 0 ? "−" : ""}${Math.abs(value)}`;

/** Swatches set from the right margin on a heading line, with an end word either side. */
function scaleKey(context: PageContext, y: number, steps: number[], left: string, right: string, extent: number) {
  const { column, p } = context, size = 40, swatch = 38, gap = 6;
  let x = column.right - measureText(right, size, "sans");
  let svg = text(right, x, y, size, { face: "sans", fill: p.ink3 });
  x -= 22;
  for (const step of [...steps].reverse()) {
    x -= swatch;
    svg += `<rect x="${x}" y="${y - swatch + 6}" width="${swatch}" height="${swatch}" fill="${shade(p, step * extent, extent)}"/>`;
    x -= gap;
  }
  return `<g data-role="scale-key">${svg}${text(left, x - 16, y, size, { face: "sans", fill: p.ink3, anchor: "end" })}</g>`;
}

/**
 * Fiscal years down, quarters across, each cell shaded by its size with the
 * exact figure inside; the year's total is a bar beside it. A year still in
 * progress prints its year-to-date total as a dashed bar, never as a full year.
 */
function heatGrid(context: PageContext, key: IncomeMetricKey, title: string, top: number) {
  const { column, p, options } = context;
  const model = buildQuarterlyMatrix(options.snapshot, key);
  const extent = Math.max(model.max, -model.min) || 1, losses = model.min < 0;
  const cellsLeft = column.left + 190, gap = 12, cell = 262, rowHeight = 132, cellHeight = rowHeight - gap;
  const barsLeft = cellsLeft + 4 * (cell + gap) + 60, barsRight = column.right;
  let svg = text(title, column.left - 3, top, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  svg += losses ? scaleKey(context, top - 8, [-1, -.5, 0, .5, 1], "Loss", "Profit", extent) : scaleKey(context, top - 8, [.1, .35, .65, 1], "Smaller", "Larger", extent);
  const headY = top + 118, gridTop = headY + 42;
  ["Q1", "Q2", "Q3", "Q4"].forEach((quarter, index) => { svg += label(quarter, cellsLeft + index * (cell + gap) + cell / 2, headY, 44, p.ink3, "middle", 5); });
  svg += label("Full year", barsLeft, headY, 44, p.ink3, "start", 5);
  const totals = model.rows.map((row) => row.fiscalYear?.value ?? row.yearToDate?.value ?? null);
  const known = totals.filter((value): value is number => value !== null);
  const high = Math.max(0, ...known), low = Math.min(0, ...known), room = 250;
  const span = barsRight - barsLeft - room * (low < 0 && high > 0 ? 2 : 1);
  const zeroX = barsLeft + (low < 0 ? room + span * -low / ((high - low) || 1) : 0);
  const at = (value: number) => zeroX + value / ((high - low) || 1) * span;
  model.rows.forEach((row, index) => {
    const y = gridTop + index * rowHeight, mid = y + cellHeight / 2;
    svg += text(String(row.year), column.left, mid + 22, 64, { face: "sans", fill: p.ink });
    row.quarters.forEach((entry, quarter) => {
      const x = cellsLeft + quarter * (cell + gap);
      if (!entry.period) {
        svg += `<rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cellHeight - 4}" fill="none" stroke="${p.rule}" stroke-width="2" stroke-dasharray="8 10" opacity=".3"/>`;
        return;
      }
      const color = entry.value === null ? p.tint : shade(p, entry.value, extent), dark = lightness(color) < .52;
      const value = formatBookValue(entry.value), mark = printedMark(entry.mark), width = measureText(value, 60, "sans");
      svg += `<rect x="${x}" y="${y}" width="${cell}" height="${cellHeight}" fill="${color}" data-quarter-cell="q${quarter + 1}_${row.year}"/>`;
      svg += text(value, x + cell / 2, mid + 21, 60, { face: "sans", fill: dark ? p.paper : (entry.value ?? 0) < 0 ? p.lossStrong : p.ink, anchor: "middle", attributes: entry.value !== null && entry.value < 0 ? 'data-negative="true"' : "" });
      if (mark) svg += text(mark, x + cell / 2 + width / 2 + 4, mid - 8, 40, { face: "sans", fill: dark ? p.paper : p.accent });
    });
    const total = totals[index], interim = !row.fiscalYear && !!row.yearToDate;
    if (total === null) { svg += text("—", zeroX + 20, mid + 21, 60, { face: "sans", fill: p.ink3 }); return; }
    const x0 = Math.min(zeroX, at(total)), x1 = Math.max(zeroX, at(total)), barHeight = 62, ink = total < 0 ? p.lossStrong : p.barStrong;
    svg += interim
      ? `<rect x="${x0.toFixed(1)}" y="${mid - barHeight / 2}" width="${Math.max(2, x1 - x0).toFixed(1)}" height="${barHeight}" fill="none" stroke="${ink}" stroke-width="4" stroke-dasharray="18 10" data-total="interim"/>`
      : `<rect x="${x0.toFixed(1)}" y="${mid - barHeight / 2}" width="${Math.max(2, x1 - x0).toFixed(1)}" height="${barHeight}" fill="${total < 0 ? p.loss : p.barStrong}" data-total="fiscal"/>`;
    const value = interim ? `${row.yearToDate!.months}M ${formatBookValue(total)}` : formatBookValue(total);
    svg += text(value, total < 0 ? x0 - 16 : x1 + 16, mid + 20, 56, { face: interim ? "serifItalic" : "sansSemibold", fill: total < 0 ? p.lossStrong : p.ink, anchor: total < 0 ? "end" : "start" });
  });
  const bottom = gridTop + model.rows.length * rowHeight - gap;
  if (low < 0) svg += `<path d="M${zeroX.toFixed(1)} ${gridTop - 12}V${bottom + 12}" stroke="${p.ink3}" stroke-width="2" opacity=".6"/>`;
  return { svg, bottom, marks: model.marksUsed.map(printedMark) };
}

export function incomeQuarterlyRecord(context: PageContext) {
  let svg = titleBlock(context, "Quarterly Record", "USD millions", { rule: true });
  const revenue = heatGrid(context, "rev", "Revenue", CONTENT_START + 140);
  const income = heatGrid(context, "ni", "Net income (loss)", revenue.bottom + 240);
  svg += revenue.svg + income.svg;
  return svg + evidenceLegend(context, [...revenue.marks, ...income.marks], income.bottom + 130).svg;
}

/**
 * Free cash flow added up quarter by quarter from January 2020: one falling
 * line, filled down to zero. It stops at a missing quarter rather than bridge it.
 */
function cumulativePanel(context: PageContext, top: number) {
  const { column, p, options } = context;
  const series = buildQuarterlySeries(options.snapshot, ["fcf"]);
  const points: Array<{ index: number; value: number; year: number; quarter: number }> = [];
  let running = 0, derived = false;
  for (const [index, entry] of series.entries()) {
    if (entry.values.fcf === null) break;
    running += entry.values.fcf; derived ||= entry.marks.fcf === "†";
    points.push({ index, value: running / 1_000_000, year: entry.year, quarter: entry.quarter });
  }
  let svg = text("Free cash flow, added up since 2020", column.left - 3, top, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  if (!points.length) return { svg, bottom: top + 120, derived };
  const plotLeft = column.left + 150, plotRight = column.right - 30, plotTop = top + 150, plotBottom = top + 1020;
  const scale = niceTicks(Math.min(0, ...points.map((point) => point.value)), Math.max(0, ...points.map((point) => point.value)), 4);
  const y = (value: number) => plotBottom - (value - scale.low) / (scale.high - scale.low) * (plotBottom - plotTop);
  const x = (index: number) => plotLeft + (index + 1) / series.length * (plotRight - plotLeft);
  for (const tick of scale.ticks) {
    if (tick !== 0) svg += hairline(plotLeft, y(tick), plotRight, p.rule, 1.2, .16);
    svg += text(signedAxis(tick), plotLeft - 28, y(tick) + 20, 52, { face: "sans", fill: p.ink3, anchor: "end" });
  }
  const trace = `M${plotLeft} ${y(0).toFixed(1)}` + points.map((point) => `L${x(point.index).toFixed(1)} ${y(point.value).toFixed(1)}`).join("");
  const last = points[points.length - 1];
  svg += `<path d="${trace}L${x(last.index).toFixed(1)} ${y(0).toFixed(1)}Z" fill="${p.loss}" opacity=".16"/>`;
  svg += `<path d="M${plotLeft} ${y(0).toFixed(1)}H${plotRight}" stroke="${p.ink}" stroke-width="2.4" opacity=".8"/>`;
  svg += `<path d="${trace}" fill="none" stroke="${p.lossStrong}" stroke-width="6" stroke-linejoin="round" data-series="cumulative-fcf"/>`;
  // Years along the zero line's foot, centred on their quarters.
  for (const year of [...new Set(series.map((entry) => entry.year))]) {
    const indices = series.flatMap((entry, index) => entry.year === year ? [index] : []);
    const start = plotLeft + indices[0] / series.length * (plotRight - plotLeft), end = x(indices[indices.length - 1]);
    svg += `<path d="M${start.toFixed(1)} ${plotBottom + 14}V${plotBottom + 40}" stroke="${p.ink3}" stroke-width="2" opacity=".5"/>`;
    svg += text(String(year), (start + end) / 2, plotBottom + 100, TYPE.axis, { face: "sans", fill: p.ink, anchor: "middle" });
  }
  // The two turning points: the end of 2024, before the expansion, and today.
  const turn = [...points].reverse().find((point) => point.year === 2024 && point.quarter === 4);
  for (const point of [turn, last].filter((entry): entry is typeof last => !!entry)) {
    const px = x(point.index), py = y(point.value), value = formatBookValue(point.value * 1_000_000) + (point === last && derived ? "†" : "");
    const caption = point === last ? `Through ${["", "March", "June", "September", "December"][point.quarter]} ${point.year}` : "Through 2024";
    svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="14" fill="${p.lossStrong}" stroke="${p.paper}" stroke-width="5"/>`;
    // Set left of the mark and under the line, which runs higher to the left.
    const lx = px - 36, ly = point === last ? py + 24 : py + 92;
    svg += text(value, lx, ly, 62, { face: "sansSemibold", fill: p.lossStrong, anchor: "end", attributes: 'data-role="cumulative-value"' });
    svg += text(caption, lx, ly + 58, 44, { face: "sans", fill: p.ink3, anchor: "end" });
  }
  return { svg, bottom: plotBottom + 100, derived };
}

/**
 * Each year's free cash flow split into what operations used and what PP&E
 * purchases cost, from one zero line; the tick is free cash flow itself.
 */
function splitPanel(context: PageContext, top: number) {
  const { column, p, options } = context;
  const record = buildAnnualRecord(options.snapshot);
  const rows = [...record.fiscal.map((period) => ({ label: period.label, period, interim: false })),
    ...(record.interim ? [{ label: interimShortLabel(record.interim), period: record.interim, interim: true }] : [])];
  let svg = text("Operations and PP&E, by year", column.left - 3, top, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  // Key on the heading's foot line, set from the right margin.
  const keyY = top + 92, size = 40;
  const entries: Array<[string, string]> = [["Operating cash flow", p.barStrong], ["PP&E purchases", p.bar]];
  let kx = column.right - measureText("Free cash flow", size, "sans");
  let key = text("Free cash flow", kx, keyY, size, { face: "sans", fill: p.ink3 }) + `<path d="M${kx - 26} ${keyY - 40}V${keyY + 8}" stroke="${p.ink}" stroke-width="6"/>`;
  kx -= 80;
  for (const [name, color] of [...entries].reverse()) {
    const width = measureText(name, size, "sans");
    key += text(name, kx - width, keyY, size, { face: "sans", fill: p.ink3 }) + `<rect x="${kx - width - 54}" y="${keyY - 32}" width="38" height="38" fill="${color}"/>`;
    kx -= width + 110;
  }
  svg += `<g data-role="split-key">${key}</g>`;
  const value = (period: typeof rows[number]["period"], key: "ocf" | "capex" | "fcf") => period.values[key];
  const lows = rows.map(({ period }) => Math.min(0, value(period, "ocf") ?? 0) + Math.min(0, value(period, "capex") ?? 0));
  const highs = rows.map(({ period }) => Math.max(0, value(period, "ocf") ?? 0));
  const low = Math.min(0, ...lows), high = Math.max(0, ...highs);
  const barsLeft = column.left + 560, barsRight = column.right - 230;
  const at = (amount: number) => barsLeft + (amount - low) / ((high - low) || 1) * (barsRight - barsLeft), zero = at(0);
  const rowTop = top + 170, pitch = 150, barHeight = 70, gap = 6;
  rows.forEach((row, index) => {
    const mid = rowTop + index * pitch + barHeight / 2, ocf = value(row.period, "ocf"), capex = value(row.period, "capex"), fcf = value(row.period, "fcf");
    svg += text(row.label, column.left, mid + 22, 64, { face: row.interim ? "serifItalic" : "sans", fill: p.ink });
    const bar = (from: number, to: number, color: string, role: string) => {
      const x0 = Math.min(at(from), at(to)), x1 = Math.max(at(from), at(to));
      if (x1 - x0 < 1) return "";
      return row.interim
        ? `<rect x="${x0.toFixed(1)}" y="${mid - barHeight / 2}" width="${(x1 - x0).toFixed(1)}" height="${barHeight}" fill="${color}" fill-opacity=".5" stroke="${color}" stroke-width="4" stroke-dasharray="18 10" data-split="${role}"/>`
        : `<rect x="${x0.toFixed(1)}" y="${mid - barHeight / 2}" width="${(x1 - x0).toFixed(1)}" height="${barHeight}" fill="${color}" data-split="${role}"/>`;
    };
    if (ocf !== null) svg += bar(0, ocf, p.barStrong, "operations");
    if (capex !== null) {
      // PP&E purchases continue outward from where operations ended, a hairline of paper between.
      const start = ocf !== null && ocf < 0 ? ocf : 0, inset = start < 0 ? gap / ((barsRight - barsLeft) / ((high - low) || 1)) : 0;
      svg += bar(start - inset, start - inset + capex, p.bar, "ppe");
    }
    if (fcf === null) return;
    const fx = at(fcf), leftEnd = at(lows[index]), rightEnd = at(highs[index]);
    svg += `<path d="M${fx.toFixed(1)} ${mid - barHeight / 2 - 16}V${mid + barHeight / 2 + 16}" stroke="${p.ink}" stroke-width="6" data-split="fcf"/>`;
    const figure = formatBookValue(fcf);
    svg += fcf < 0
      ? text(figure, Math.min(leftEnd, fx) - 22, mid + 21, 58, { face: "sansSemibold", fill: p.lossStrong, anchor: "end", attributes: 'data-negative="true"' })
      : text(figure, Math.max(rightEnd, fx) + 22, mid + 21, 58, { face: "sansSemibold", fill: p.ink });
  });
  const bottom = rowTop + rows.length * pitch;
  svg += `<path d="M${zero.toFixed(1)} ${rowTop - 24}V${bottom - pitch + barHeight + 24}" stroke="${p.ink}" stroke-width="2.4" opacity=".7"/>`;
  return { svg, bottom };
}

export function cashQuarterlyRecord(context: PageContext) {
  let svg = titleBlock(context, "Where the Cash Went", "USD millions", { rule: true });
  const cumulative = cumulativePanel(context, CONTENT_START + 140);
  const split = splitPanel(context, cumulative.bottom + 260);
  svg += cumulative.svg + split.svg;
  return svg + evidenceLegend(context, cumulative.derived ? ["†"] : [], split.bottom + 60).svg;
}
