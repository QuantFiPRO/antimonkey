import { analystReport, analystTarget, formatUsd } from "../../../../shared/data/financial-book/company/analystCoverage";
import { hairline, label, paragraph, text } from "../../svg";
import { fitSize } from "../../typeset";
import { isRasterUri, TITLE_BASELINE, type PageContext } from "../common";
import { reportIdForPage } from "../../../edition/state/config";

/** US Letter proportions of a report's first page. */
const COVER_ASPECT = 11 / 8.5;
/** The four facts printed under the report, in this order. */
const METRICS_TOP = 3090;

const shortDate = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * One report to a page: its first page, as large as the page allows, lying on
 * the binder page when the private desktop adapter supplies it, otherwise a
 * plain typeset title card. Beneath it, one row of four facts from the report.
 * Nothing of the report's body is printed; attribution and the verbatim
 * rating line live in the detailed view.
 */
export function analystReportPage(context: PageContext) {
  const { options, p, column } = context;
  const report = analystReport(reportIdForPage(context.pageId) ?? undefined);
  const target = analystTarget(report);
  let svg = text(report.firm, column.left - 4, TITLE_BASELINE - 20, fitSize(report.firm, column.width, 112, 84, "serif"), { face: "serif", fill: p.ink, attributes: 'data-role="page-title"' });
  const top = TITLE_BASELINE + 90;
  const coverHeight = METRICS_TOP - 110 - top, coverWidth = Math.round(coverHeight / COVER_ASPECT);
  const x = Math.round((column.left + column.right - coverWidth) / 2);
  const cover = options.analystCovers?.[report.id];
  svg += `<g id="analyst-cover" data-report="${report.id}">`;
  svg += `<rect x="${x}" y="${top}" width="${coverWidth}" height="${coverHeight}" fill="#ffffff" filter="url(#paperShadow)"/>`;
  if (cover && isRasterUri(cover) && options.destination !== "public") {
    svg += `<image x="${x}" y="${top}" width="${coverWidth}" height="${coverHeight}" href="${cover}" preserveAspectRatio="xMidYMin slice"/>`;
  } else {
    // Title card: the report's own bibliographic facts, set like a title page.
    svg += label("Equity research", x + 110, top + 220, 44, p.ink3, "start", 6);
    svg += text(report.firm, x + 110, top + 380, fitSize(report.firm, coverWidth - 220, 92, 64, "serif"), { face: "serif", fill: p.ink });
    svg += hairline(x + 110, top + 450, x + coverWidth - 110, p.rule, 2, .5);
    svg += paragraph(report.title, x + 110, top + 590, coverWidth - 220, 70, 92, { face: "serif", fill: p.ink }).svg;
    svg += text(report.analysts.join(" · "), x + 110, top + coverHeight - 200, 50, { face: "sans", fill: p.ink3 });
  }
  svg += `<rect x="${x}" y="${top}" width="${coverWidth}" height="${coverHeight}" fill="none" stroke="#c9c8c2" stroke-width="2"/>`;
  svg += "</g>";

  // One row, four columns: length, publication date, price at report, target.
  const metrics: Array<[string, string]> = [
    ["Length", `${report.pages} pages`],
    ["Published", shortDate(report.reportDate)],
    ["Price at report", report.priceAtReportUsd === null ? "—" : formatUsd(report.priceAtReportUsd)],
    [target.label, target.value],
  ];
  const gutter = 60, cell = (column.width - gutter * 3) / 4;
  svg += hairline(column.left, METRICS_TOP, column.right, p.rule, 3, .9);
  metrics.forEach(([name, value], index) => {
    const mx = column.left + index * (cell + gutter);
    svg += `<g data-role="report-metric">` + label(name, mx, METRICS_TOP + 82, 40, p.ink3, "start", 5)
      + text(value, mx - 2, METRICS_TOP + 196, fitSize(value, cell, 84, 60, "serif"), { face: "serif", fill: p.ink }) + "</g>";
    if (index) svg += `<path d="M${mx - gutter / 2} ${METRICS_TOP + 36}V${METRICS_TOP + 210}" stroke="${p.rule}" stroke-width="1.2" opacity=".2"/>`;
  });
  return svg;
}
