import { bookChangeLabel, buildInterimStatement, formatBookValue, printedMark, statementNotes } from "../../../edition/content/content";
import { hairline, label, labelWidth, paragraph, text } from "../../svg";
import { fitSize } from "../../typeset";
import { evidenceLegend, sectionTitle, titleBlock, titleRuleY, type PageContext } from "../common";
import { figureTable, groupedColumns, rightColumns, type TableRow } from "./tables";

const percent = (value: number | null) => value === null ? "—" : `${value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`;

export interface KeyFigure { label: string; value: string; change: string; basis: string }

/**
 * Key figures in one row of four columns: a small label, the figure, and its
 * actual change in smaller type beneath. Labels and figures fit their column
 * by size, never by wrapping. The row hangs from the title's own rule, so the
 * page carries one separator beneath its title, never two stacked. Returns the
 * row's lower rule.
 */
export function keyFigureRow(context: PageContext, top: number, items: readonly KeyFigure[]) {
  const { column, p } = context;
  const gutter = 64, cellWidth = (column.width - gutter * (items.length - 1)) / items.length;
  let svg = "";
  items.forEach((item, index) => {
    const x = column.left + index * (cellWidth + gutter);
    let labelSize = 42;
    while (labelSize > 34 && labelWidth(item.label, labelSize, 4) > cellWidth) labelSize -= 1;
    svg += label(item.label, x, top + 92, labelSize, p.ink2, "start", 4);
    const size = fitSize(item.value, cellWidth - 8, 126, 92, "serif");
    svg += text(item.value, x - 4, top + 238, size, { face: "serif", fill: p.ink, attributes: 'data-role="key-figure"' });
    const adverse = item.change.startsWith("−");
    svg += text(`${item.change} ${item.basis}`.trim(), x, top + 310, 44, { face: "sansSemibold", fill: adverse ? p.lossStrong : p.ink3, attributes: 'data-role="key-change"' });
    if (index) svg += `<path d="M${x - gutter / 2} ${top + 48}V${top + 320}" stroke="${p.rule}" stroke-width="1.2" opacity=".18"/>`;
  });
  const bottom = top + 356;
  return { svg: svg + hairline(column.left, bottom, column.right, p.rule, 1.6, .32), bottom };
}

function notesBlock(context: PageContext, notes: ReturnType<typeof statementNotes>, top: number, limit: number) {
  const { column, p } = context;
  if (!notes.length) return { svg: "", bottom: top };
  let svg = label("Notes", column.left, top, 42, p.ink3, "start", 5), y = top + 92;
  notes.forEach((note, index) => {
    const block = paragraph(note.text, column.left + 74, y, column.width - 74, 58, 78, { face: "sans", fill: p.ink });
    if (block.bottom > limit) throw new Error(`Note ${index + 1} overflows the ${context.pageId} page; revise the layout instead of dropping it.`);
    svg += text(String(index + 1), column.left + 12, y, 58, { face: "serifBold", fill: p.accent }) + block.svg;
    y = block.bottom + 100;
  });
  return { svg, bottom: y - 100 };
}

export function incomeStatementPage(context: PageContext) {
  const { column, options } = context;
  const model = buildInterimStatement(options.snapshot, "income");
  const row = (key: string) => model.rows.find((entry) => entry.key === key)!;
  const units = "USD millions, except per share";
  let svg = titleBlock(context, model.quarterTitle, units, { rule: true });
  const oi = row("oi"), ni = row("ni");
  const figures = keyFigureRow(context, titleRuleY(context, model.quarterTitle, units), [
    { label: "Revenue", value: formatBookValue(row("rev").quarter), change: row("rev").quarterChange, basis: "y/y" },
    { label: "Gross profit", value: formatBookValue(row("gp").quarter), change: row("gp").quarterChange, basis: "y/y" },
    { label: (oi.quarter ?? 0) < 0 ? "Operating loss" : "Operating income", value: formatBookValue(oi.quarter), change: oi.quarterChange, basis: "y/y" },
    { label: (ni.quarter ?? 0) < 0 ? "Net loss" : "Net income", value: formatBookValue(ni.quarter), change: ni.quarterChange, basis: "y/y" },
  ]);
  svg += figures.svg;
  const years = [String(model.year), String(model.year - 1)];
  const columns = groupedColumns(column.right, [years, years], 268, 44, 96);
  const cell = (value: number | null, unit: "USD" | "USD/shares", mark: "" | "†" | "‡") => ({ value: formatBookValue(value, unit), mark: printedMark(mark) });
  const rows: TableRow[] = model.rows.map((entry) => ({
    key: entry.key, label: entry.label, strong: entry.subtotal || entry.emphasis, subtotal: entry.subtotal, band: entry.key === "ni",
    cells: [cell(entry.quarter, entry.unit, entry.marks.quarter), cell(entry.priorQuarter, entry.unit, entry.marks.priorQuarter), cell(entry.ytd, entry.unit, entry.marks.ytd), cell(entry.priorYtd, entry.unit, entry.marks.priorYtd)],
  }));
  const margin = model.grossMargin!, operating = model.operatingMargin!;
  rows.push({ key: "gross-margin", label: "Gross margin", italic: true, cells: [margin.quarter, margin.priorQuarter, margin.ytd, margin.priorYtd].map((value) => percent(value)) });
  rows.push({ key: "operating-margin", label: "Operating margin", italic: true, cells: [operating.quarter, operating.priorQuarter, operating.ytd, operating.priorYtd].map((value) => percent(value)) });
  const table = figureTable(context, {
    top: figures.bottom + 170, columns, rows, rowPitch: 116, figureSize: 72, labelSize: 70, headingSize: 58, negatives: true,
    groups: [{ heading: model.quarterHeading, from: 0, to: 1 }, { heading: model.ytdHeading ?? "Year to date", from: 2, to: 3 }],
  });
  svg += table.svg;
  const legend = evidenceLegend(context, model.rows.flatMap((entry) => Object.values(entry.marks).map(printedMark)), table.bottom + 96);
  svg += legend.svg;
  svg += notesBlock(context, statementNotes(options.snapshot, "income"), legend.bottom + 170, 3370).svg;
  return svg;
}

export function cashFlowStatementPage(context: PageContext) {
  const { column, options } = context;
  const model = buildInterimStatement(options.snapshot, "cash");
  const row = (key: string) => model.rows.find((entry) => entry.key === key)!;
  const balance = options.snapshot.balanceSheets.find((sheet) => sheet.periodEnd === model.quarter.periodEnd) ?? null;
  const yearEnd = options.snapshot.balanceSheets.find((sheet) => sheet.periodEnd === `${model.year - 1}-12-31`) ?? null;
  const title = `Cash Flows · ${model.quarterTitle}`;
  let svg = titleBlock(context, title, "USD millions", { rule: true });
  const cashChange = balance && yearEnd ? bookChangeLabel(balance.values.cashAndEquivalents ?? null, yearEnd.values.cashAndEquivalents ?? null) : "—";
  const periodEnd = new Date(`${model.quarter.periodEnd}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const figures = keyFigureRow(context, titleRuleY(context, title, "USD millions"), [
    { label: "Op. cash flow", value: formatBookValue(row("ocf").quarter), change: row("ocf").quarterChange, basis: "y/y" },
    { label: "PP&E purchases", value: formatBookValue(row("capex").quarter), change: row("capex").quarterChange, basis: "y/y" },
    { label: "Free cash flow", value: formatBookValue(row("fcf").quarter), change: row("fcf").quarterChange, basis: "y/y" },
    { label: `Cash, ${periodEnd}`, value: formatBookValue(balance?.values.cashAndEquivalents ?? null), change: cashChange, basis: "YTD" },
  ]);
  svg += figures.svg;
  const years = [String(model.year), String(model.year - 1)];
  const columns = groupedColumns(column.right, [years, years], 268, 44, 96);
  const cell = (value: number | null, mark: "" | "†" | "‡") => ({ value: formatBookValue(value), mark: printedMark(mark) });
  const table = figureTable(context, {
    top: figures.bottom + 170, columns, rowPitch: 136, figureSize: 72, labelSize: 70, headingSize: 58, negatives: true,
    groups: [{ heading: model.quarterHeading, from: 0, to: 1 }, { heading: model.ytdHeading ?? "Year to date", from: 2, to: 3 }],
    rows: model.rows.map((entry) => ({ key: entry.key, label: entry.label, strong: entry.emphasis, subtotal: entry.subtotal, band: entry.key === "fcf",
      cells: [cell(entry.quarter, entry.marks.quarter), cell(entry.priorQuarter, entry.marks.priorQuarter), cell(entry.ytd, entry.marks.ytd), cell(entry.priorYtd, entry.marks.priorYtd)] })),
  });
  svg += table.svg;
  let y = table.bottom + 260;
  if (balance) {
    svg += sectionTitle(context, "Liquidity", y);
    const securities = (sheet: typeof balance | null) => sheet ? ((sheet.values.currentHeldToMaturityDebtSecurities ?? 0) + (sheet.values.noncurrentHeldToMaturityDebtSecurities ?? 0)) || null : null;
    const balanceColumns = rightColumns(column.right, [model.periodEndLabel.replace(/, \d{4}$/, ""), "December 31"], 440, 50);
    const total = (sheet: typeof balance | null) => sheet && sheet.values.cashAndEquivalents !== null && sheet.values.cashAndEquivalents !== undefined ? sheet.values.cashAndEquivalents + (securities(sheet) ?? 0) : null;
    const liquidity = figureTable(context, {
      top: y + 170, columns: balanceColumns, rowPitch: 128, headingSize: 56, figureSize: 74, labelSize: 70,
      rows: [
        { key: "cash", label: "Cash and cash equivalents", cells: [formatBookValue(balance.values.cashAndEquivalents ?? null), formatBookValue(yearEnd?.values.cashAndEquivalents ?? null)] },
        { key: "htm", label: "Held-to-maturity debt securities", cells: [formatBookValue(securities(balance)), formatBookValue(securities(yearEnd))] },
        { key: "liquid", label: "Cash and securities", strong: true, subtotal: true, cells: [formatBookValue(total(balance)), formatBookValue(total(yearEnd))] },
      ],
    });
    svg += liquidity.svg; y = liquidity.bottom + 110;
  }
  svg += evidenceLegend(context, model.rows.flatMap((entry) => Object.values(entry.marks).map(printedMark)), y).svg;
  return svg;
}
