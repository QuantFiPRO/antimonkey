import { breakLines, fitSize } from "../../typeset";
import { hairline, label, text } from "../../svg";
import { TYPE } from "../../theme";
import type { PageContext } from "../common";

export interface TableColumn { heading: string; subheading?: string; right: number; width: number }
export interface TableCell { value: string; mark?: string; muted?: boolean; italic?: boolean }
export interface TableRow {
  label: string;
  cells: readonly (TableCell | string)[];
  key?: string;
  strong?: boolean;
  /** Draw a rule above the row, as a printed statement does for subtotals. */
  subtotal?: boolean;
  /** A faint band behind the row for the bottom-line figure. */
  band?: boolean;
  italic?: boolean;
  indent?: number;
  /** A small tracked caption that groups the rows beneath it; it carries no figures. */
  heading?: boolean;
}
export interface TableGroup { heading: string; from: number; to: number }

/** A printed negative: a parenthesised amount or a minus-signed figure. */
export const isNegativeFigure = (value: string) => /(?:^|\s)(?:\(\$?\d|[−-]\$?\d)/.test(value.trim());

/**
 * Printed financial table: right-aligned tabular figures, parenthesised losses,
 * evidence marks hung outside the figure so columns stay aligned. A label that
 * needs two lines grows its row downward and its figures sit on the last line,
 * as in a printed statement. Group headings always set on one line, sized to
 * their span. With `negatives`, losses and outflows print in red.
 */
export function figureTable(context: PageContext, options: {
  top: number; columns: readonly TableColumn[]; rows: readonly TableRow[]; groups?: readonly TableGroup[];
  rowPitch?: number; figureSize?: number; labelSize?: number; labelHeading?: string; headingSize?: number; negatives?: boolean;
}) {
  const { column, p } = context;
  const pitch = options.rowPitch ?? 120, figureSize = options.figureSize ?? TYPE.figure, labelSize = options.labelSize ?? TYPE.rowLabel;
  const headingSize = options.headingSize ?? TYPE.columnHead;
  const firstFigureLeft = Math.min(...options.columns.map((entry) => entry.right - entry.width));
  const labelWidth = firstFigureLeft - 40 - column.left;
  let svg = `<g data-financial-table="true" font-variant-numeric="tabular-nums lining-nums">`;
  let y = options.top;
  if (options.groups?.length) {
    const spans = options.groups.map((group) => ({
      heading: group.heading, left: options.columns[group.from].right - options.columns[group.from].width, right: options.columns[group.to].right,
    }));
    // One size for every group, the largest at which each heading fits its span.
    const size = Math.min(...spans.map((span) => fitSize(span.heading, span.right - span.left - 12, 46, 34, "sansSemibold")));
    for (const span of spans) {
      svg += text(span.heading, (span.left + span.right) / 2, y, size, { face: "sansSemibold", fill: p.ink2, anchor: "middle", attributes: 'data-role="group-heading"' });
      svg += hairline(span.left + 10, y + 30, span.right, p.rule, 2, .55);
    }
    y += 118;
  }
  if (options.labelHeading) svg += label(options.labelHeading, column.left, y, 46, p.ink3, "start", 4);
  const headingDepth = Math.max(1, ...options.columns.map((entry) => breakLines(entry.heading, entry.width, { size: headingSize, face: "sansBold", balanced: true }).length));
  for (const entry of options.columns) {
    const lines = breakLines(entry.heading, entry.width, { size: headingSize, face: "sansBold", balanced: true });
    const offset = (headingDepth - lines.length) * headingSize * 1.12;
    lines.forEach((line, index) => { svg += text(line, entry.right, y - (headingDepth - 1) * headingSize * 1.12 + offset + index * headingSize * 1.12, headingSize, { face: "sansBold", fill: p.ink, anchor: "end" }); });
    if (entry.subheading) svg += label(entry.subheading, entry.right, y + 58, 44, p.ink3, "end", 4);
  }
  y += options.columns.some((entry) => entry.subheading) ? 98 : 40;
  svg += hairline(column.left, y, column.right, p.rule, 3.2, .9);
  y += pitch * .8;
  let lastBottom = y;
  for (const row of options.rows) {
    if (row.heading) {
      // A caption row sits closer to the rows it introduces than to those above.
      const captionY = y - pitch * .08;
      if (row.subtotal) svg += hairline(column.left, captionY - pitch * .62, column.right, p.rule, 1.8, .6);
      svg += label(row.label, column.left, captionY, Math.round(labelSize * .66), p.ink3, "start", 5, "sansSemibold", `data-row="${row.key ?? row.label}"`);
      y += pitch * .66;
      continue;
    }
    const face = row.strong ? "sansSemibold" : row.italic ? "serifItalic" : "sans";
    const lines = breakLines(row.label, labelWidth - (row.indent ?? 0), { size: labelSize, face, balanced: true });
    const extra = (lines.length - 1) * labelSize * 1.1;
    const figureY = y + extra;
    if (row.band) svg += `<rect x="${column.left - 26}" y="${y - pitch * .68}" width="${column.width + 52}" height="${pitch * .94 + extra}" fill="${p.tint}"/>`;
    if (row.subtotal) svg += hairline(firstFigureLeft - 10, y - pitch * .7, column.right, p.rule, 1.8, .6);
    svg += `<g data-row="${row.key ?? row.label}">`;
    lines.forEach((line, index) => {
      svg += text(line, column.left + (row.indent ?? 0), y + index * labelSize * 1.1, labelSize, { face, fill: row.italic ? p.ink2 : p.ink });
    });
    row.cells.forEach((cell, index) => {
      const value = typeof cell === "string" ? { value: cell } : cell;
      const entry = options.columns[index];
      if (!entry || !value.value) return;
      const cellFace = value.italic || row.italic ? "serifItalic" : row.strong ? "sansBold" : "sans";
      const negative = options.negatives && isNegativeFigure(value.value);
      const fill = negative ? p.lossStrong : value.muted ? p.ink3 : row.italic ? p.ink2 : p.ink;
      svg += text(value.value, entry.right, figureY, figureSize, { face: cellFace, fill, anchor: "end", attributes: `data-value="${index}"${negative ? ' data-negative="true"' : ""}` });
      if (value.mark) svg += text(value.mark, entry.right + 6, figureY - figureSize * .4, Math.round(figureSize * .6), { face: "serif", fill: p.accent });
    });
    lastBottom = figureY + pitch * .3;
    svg += hairline(column.left, lastBottom, column.right, p.rule, 1.2, .2) + "</g>";
    y = figureY + pitch;
  }
  return { svg: svg + "</g>", bottom: lastBottom };
}

/** Columns laid out from the outer text edge inward, at a fixed figure width. */
export function rightColumns(right: number, headings: readonly (string | { heading: string; subheading?: string })[], width: number, gap = 34): TableColumn[] {
  return headings.map((heading, index) => {
    const value = typeof heading === "string" ? { heading } : heading;
    return { ...value, right: right - (headings.length - 1 - index) * (width + gap), width };
  });
}

/** Two-level statement columns: figure columns inside a group, wider gaps between groups. */
export function groupedColumns(right: number, groups: readonly (readonly string[])[], width: number, gap: number, groupGap: number): TableColumn[] {
  const columns: TableColumn[] = [];
  let edge = right;
  for (let group = groups.length - 1; group >= 0; group--) {
    for (let index = groups[group].length - 1; index >= 0; index--) {
      columns.unshift({ heading: groups[group][index], right: edge, width });
      edge -= width + (index ? gap : groupGap);
    }
  }
  return columns;
}
