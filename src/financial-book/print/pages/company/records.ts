import type { IncomeMetricKey } from "../../../../shared/utils/market/financials/financials";
import { buildAnnualRecord, formatBookValue, interimHeading, interimShortLabel } from "../../../edition/content/content";
import { label, text } from "../../svg";
import { measureText } from "../../typeset";
import { TYPE } from "../../theme";
import { niceTicks } from "../markets/charts";
import { CONTENT_START, titleBlock, type PageContext } from "../common";
import { figureTable, isNegativeFigure, rightColumns, type TableRow } from "./tables";

/** Completed fiscal years, then the interim period and its matched comparative. */
export function historicalRecordPage(context: PageContext) {
  const { column, p, options } = context;
  const record = buildAnnualRecord(options.snapshot);
  let svg = titleBlock(context, "Annual Record", "USD millions", { rule: true });
  // Short headings, each on one line, over six even columns.
  const keys: Array<[IncomeMetricKey, string]> = [["rev", "Revenue"], ["gp", "Gross"], ["oi", "Op. income"], ["ni", "Net"], ["ocf", "OCF"], ["fcf", "FCF"]];
  const columns = rightColumns(column.right, keys.map(([, heading]) => heading), 274, 16);
  const fiscalRows: TableRow[] = record.fiscal.map((period) => ({
    key: period.key, label: period.label, strong: period === record.fiscal[record.fiscal.length - 1],
    cells: keys.map(([key]) => formatBookValue(period.values[key])),
  }));
  const interimRows: TableRow[] = [record.interim, record.interimPrior].filter((period): period is NonNullable<typeof period> => !!period).map((period) => ({
    key: `${period.key}-interim`, label: interimShortLabel(period), italic: true,
    cells: keys.map(([key]) => formatBookValue(period.values[key])),
  }));
  const table = figureTable(context, { top: CONTENT_START + 150, columns, rows: [...fiscalRows], rowPitch: 118, figureSize: 64, labelSize: 70, headingSize: 48, negatives: true });
  svg += table.svg;
  let y = table.bottom + 130;
  if (interimRows.length) {
    svg += label(record.interim ? interimHeading(record.interim) : "", column.left, y, 42, p.ink3, "start", 5);
    const interim = figureTable(context, { top: y + 34, columns: columns.map((entry) => ({ ...entry, heading: "" })), rows: interimRows, rowPitch: 118, figureSize: 64, labelSize: 70, headingSize: 46, negatives: true });
    svg += interim.svg; y = interim.bottom + 190;
  }
  return svg + marginPlot(context, y, record);
}

const signedPercent = (value: number) => `${value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;

/**
 * Margins and per-share results, a year to a row: gross margin and operating
 * margin each as a bar from its own zero on its own fitted scale, so a 25%
 * gross margin reads well clear of a 4% one instead of both sitting near zero
 * beside an operating loss. Losses print red; diluted EPS closes each row.
 * Derived ratios stay apart from reported amounts.
 */
function marginPlot(context: PageContext, top: number, record: ReturnType<typeof buildAnnualRecord>) {
  const { column, p } = context;
  let svg = text("Margins & per-share results", column.left - 3, top, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  const panels = [
    { key: "gross" as const, heading: "Gross margin", left: column.left + 200, right: column.left + 950, fill: p.barStrong },
    { key: "operating" as const, heading: "Operating margin", left: column.left + 1150, right: column.left + 1760, fill: p.bar },
  ];
  const headY = top + 120, rowTop = headY + 50, pitch = 118, height = 54, epsX = column.right;
  svg += label("Diluted EPS", epsX, headY, 40, p.ink3, "end", 4);
  const rowsBottom = rowTop + record.margins.length * pitch - (pitch - height);
  for (const panel of panels) {
    const values = record.margins.map((entry) => entry[panel.key]).filter((value): value is number => value !== null && Number.isFinite(value));
    const scale = niceTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
    const at = (value: number) => panel.left + (value - scale.low) / (scale.high - scale.low) * (panel.right - panel.left);
    svg += label(panel.heading, panel.left, headY, 40, p.ink3, "start", 4);
    for (const tick of scale.ticks) {
      svg += `<path d="M${at(tick).toFixed(1)} ${rowTop - 18}V${rowsBottom + 18}" stroke="${tick === 0 ? p.ink : p.rule}" stroke-width="${tick === 0 ? 2.4 : 1.2}" opacity="${tick === 0 ? .75 : .16}"/>`;
      svg += text(`${signedPercent(tick).replace(".0%", "%")}`, at(tick), rowsBottom + 76, 40, { face: "sans", fill: p.ink3, anchor: "middle" });
    }
    record.margins.forEach((entry, index) => {
      const value = entry[panel.key], y = rowTop + index * pitch;
      if (value === null || !Number.isFinite(value)) { svg += text("—", at(0) + 16, y + 40, 46, { face: "sans", fill: p.ink3 }); return; }
      const x0 = Math.min(at(0), at(value)), x1 = Math.max(at(0), at(value)), loss = value < 0;
      svg += `<rect x="${x0.toFixed(1)}" y="${y}" width="${Math.max(3, x1 - x0).toFixed(1)}" height="${height}" fill="${loss ? p.loss : panel.fill}" data-margin="${panel.key}"/>`;
      // The figure sits past the bar's end; where the panel edge leaves no room it moves inside the bar.
      const figure = signedPercent(value), width = measureText(figure, 46, "sansSemibold");
      const outside = loss ? x0 - 14 - width >= panel.left - 30 : x1 + 14 + width <= panel.right + 60;
      const x = loss ? (outside ? x0 - 14 : x0 + 14) : (outside ? x1 + 14 : x1 - 14);
      svg += text(figure, x, y + 40, 46, { face: "sansSemibold", fill: outside ? (loss ? p.lossStrong : p.ink) : p.paper, anchor: loss ? (outside ? "end" : "start") : (outside ? "start" : "end"), attributes: 'data-role="margin-value"' });
    });
  }
  record.margins.forEach((entry, index) => {
    const y = rowTop + index * pitch;
    svg += text(entry.label, column.left, y + 42, 60, { face: "sans", fill: p.ink });
    const period = record.fiscal[index], value = period?.values.eps == null ? "—" : formatBookValue(period.values.eps, "USD/shares");
    svg += text(value, epsX, y + 42, 54, { face: "sans", fill: isNegativeFigure(value) ? p.lossStrong : value === "—" ? p.ink3 : p.ink, anchor: "end", attributes: 'data-role="eps"' });
  });
  return svg;
}
