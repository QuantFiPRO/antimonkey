import { BOOK_EDITION } from "../../../../shared/data/financial-book/schema/edition";
import type { RegisterRow } from "../../../../shared/data/financial-book/schema/edition";
import { registerPageIndex } from "../../../edition/state/config";
import { buildOwnershipModel, formatSignedPercent, quarterLabel, registerPage, signed } from "../../../edition/content/research/research";
import { hairline, label, labelWidth, text } from "../../svg";
import { fitSize, measureText } from "../../typeset";
import { titleBlock, titleRuleY, type PageContext } from "../common";
import { quarterlyPanel } from "../markets/charts";
import { keyFigureRow } from "../company/statements";

const compactMillions = (shares: number) => `${(shares / 1e6).toFixed(2)}M`;

/**
 * Institutional ownership at a glance: the latest reported 13F population,
 * its change on the same quarter a year earlier, and five years of quarters.
 * The headline is the 13F census; the fund add-on is labelled an estimate.
 */
export function institutionsOverviewPage(context: PageContext) {
  const { p, column } = context;
  const model = buildOwnershipModel();
  const { latest, prior } = model;
  let svg = titleBlock(context, "Institutional Ownership", model.quarter, { rule: true });
  const figures = keyFigureRow(context, titleRuleY(context, "Institutional Ownership", model.quarter), [
    { label: "13F ownership", value: `${latest.pct?.toFixed(1)}%`, change: model.pointChange === null ? "—" : `${signed(model.pointChange, Math.abs(model.pointChange).toFixed(1))} pts`, basis: "y/y" },
    { label: "13F managers", value: String(latest.managers), change: model.managerChange === null ? "—" : signed(model.managerChange, String(Math.abs(model.managerChange))), basis: "y/y" },
    { label: "Shares reported", value: compactMillions(latest.shares), change: formatSignedPercent(model.shareChangePct, 0), basis: "y/y" },
    ...(latest.combined ? [{ label: "13F + funds est.", value: `${latest.combined.pct?.toFixed(1)}%`, change: `${latest.combined.institutions} est. groups`, basis: "" }] : []),
  ]);
  svg += figures.svg;
  const bars = model.history;
  const yearAgo = bars.findIndex((bar) => bar.quarter === prior?.quarter);
  const latestIndex = bars.length - 1;
  svg += quarterlyPanel(context, {
    top: figures.bottom + 200, height: 1060, title: "Share of outstanding stock held, %",
    bars: bars.map((bar) => ({ year: bar.year, quarter: bar.q, value: bar.pct })),
    positive: p.bar, negative: p.bar, strong: p.ink, emphasis: yearAgo >= 0 ? [yearAgo] : [],
    labelled: [latestIndex, yearAgo, 0], ticks: 4,
    format: (value) => `${value.toFixed(1)}%`, axis: (value) => `${Math.round(value)}%`,
  });
  svg += quarterlyPanel(context, {
    top: figures.bottom + 1530, height: 640, title: "Institutional owners (13F managers)",
    bars: bars.map((bar) => ({ year: bar.year, quarter: bar.q, value: bar.managers })),
    positive: p.bar, negative: p.bar, strong: p.ink, emphasis: yearAgo >= 0 ? [yearAgo] : [],
    labelled: [latestIndex, yearAgo], ticks: 3,
    format: (value) => String(Math.round(value)), axis: (value) => String(Math.round(value)),
  });
  // Position changes in one line; new positions print in the register's green.
  const positions = latest.positions;
  const runs: Array<[string, string, "sans" | "sansSemibold"]> = [
    [`New ${positions.new}`, p.gain, "sansSemibold"], ["·", p.ink3, "sans"], [`Increased ${positions.increased}`, p.ink2, "sans"], ["·", p.ink3, "sans"], [`Decreased ${positions.decreased}`, p.ink2, "sans"],
  ];
  svg += label(`${model.quarter} positions`, column.left, 3326, 36, p.ink3, "start", 5);
  let x = column.left + labelWidth(`${model.quarter} positions`, 36, 5) + 44;
  for (const [value, fill, face] of runs) {
    svg += text(value, x, 3330, 46, { face, fill });
    x += measureText(value, 46, face) + 28;
  }
  return svg;
}

/* -------------------------------------------------------------- register */

const LEGAL_SUFFIX = /,?\s+(?:Inc\.?|Incorporated|LLC|L\.L\.C\.|LP|L\.P\.|LLP|Ltd\.?|Limited|Corp\.?|Corporation|Co\.?|PLC|N\.A\.|S\.A\.|AG|SE|GmbH|B\.V\.|N\.V\.)$/i;

/**
 * A filer's name on one ledger line: full size if it fits, then a little
 * smaller, then without its legal suffix, then cut at a word with an ellipsis.
 * The complete SEC filer name is always in the detailed view.
 */
export function ledgerName(name: string, width: number, size = 48): { value: string; size: number } {
  const minimum = Math.round(size * .88);
  const fits = (value: string, at: number) => measureText(value, at, "sans") <= width;
  if (fits(name, size)) return { value: name, size };
  const smaller = fitSize(name, width, size, minimum, "sans");
  if (fits(name, smaller)) return { value: name, size: smaller };
  let value = name;
  while (LEGAL_SUFFIX.test(value)) value = value.replace(LEGAL_SUFFIX, "");
  if (fits(value, minimum)) return { value, size: fitSize(value, width, size, minimum, "sans") };
  const words = value.split(/\s+/);
  while (words.length > 1 && !fits(`${words.join(" ")}…`, minimum)) words.pop();
  return { value: `${words.join(" ").replace(/[,;&]$/, "")}…`, size: minimum };
}

/**
 * Sixty ledger lines between the running head and the page controls. The
 * register prints no title block or footnotes: the running head names it, and
 * amendments and treatments stay in the detailed view.
 */
export const REGISTER_LAYOUT = { header: 296, firstRow: 374, pitch: 49, size: 40 } as const;
const shortDate = (value: string | null) => value ? new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "—";

function changeCell(row: RegisterRow, p: PageContext["p"]): { value: string; fill: string; face: "sans" | "sansSemibold" } {
  if (row.change.status === "new") return { value: "New", fill: p.gain, face: "sansSemibold" };
  if (row.change.status === "closed") return { value: "Closed", fill: p.lossStrong, face: "sansSemibold" };
  if (row.change.shares === 0) return { value: "0", fill: p.ink3, face: "sans" };
  return { value: signed(row.change.shares, Math.abs(row.change.shares).toLocaleString("en-US")), fill: p.ink, face: "sans" };
}

/** The register's running head: the chapter, the ledger and its quarter. */
export const registerHeading = (roman: string) => `${roman} · 13F Register · ${quarterLabel(BOOK_EDITION.ownership.register.quarter)}`;

/**
 * The register of every reporting 13F manager in the edition's quarter,
 * largest position first, set as a dense ledger across its facing spreads.
 */
export function registerLedgerPage(context: PageContext) {
  const { p, column, pageId } = context;
  const ownership = BOOK_EDITION.ownership;
  const page = registerPage(registerPageIndex(pageId)!);
  const R = column.right, L = column.left, size = REGISTER_LAYOUT.size;
  const cols = { rank: L + 62, name: L + 96, shares: R - 790, pct: R - 590, change: R - 250, filed: R };
  const nameWidth = cols.shares - 250 - cols.name;
  const heading = (value: string, x: number, anchor: "start" | "end") => label(value, x, REGISTER_LAYOUT.header, 34, p.ink3, anchor, 5);
  let svg = heading("No.", cols.rank, "end") + heading("Institution", cols.name, "start") + heading("Shares", cols.shares, "end")
    + heading("% Out.", cols.pct, "end") + heading("Q/Q change", cols.change, "end") + heading("Filed", cols.filed, "end");
  svg += hairline(L, REGISTER_LAYOUT.header + 24, R, p.rule, 2.2, .75);
  page.rows.forEach((row, index) => {
    const y = REGISTER_LAYOUT.firstRow + index * REGISTER_LAYOUT.pitch;
    const name = ledgerName(row.name, nameWidth, size);
    const change = changeCell(row, p);
    svg += `<g data-register-row="${row.rank}" data-cik="${row.cik}">`;
    svg += text(String(row.rank), cols.rank, y, 34, { face: "sans", fill: p.ink3, anchor: "end" });
    svg += text(name.value, cols.name, y, name.size, { face: "sans", fill: p.ink });
    svg += text(row.shares.toLocaleString("en-US"), cols.shares, y, size, { face: "sans", fill: p.ink, anchor: "end" });
    const pct = row.pctOutstanding >= .01 ? `${row.pctOutstanding.toFixed(2)}%` : "<0.01%";
    svg += text(pct, cols.pct, y, size, { face: "sans", fill: row.pctOutstanding >= .01 ? p.ink : p.ink3, anchor: "end" });
    svg += text(change.value, cols.change, y, size, { face: change.face, fill: change.fill, anchor: "end", attributes: `data-change="${row.change.status}"` });
    svg += text(shortDate(row.filingDate), cols.filed, y, 36, { face: "sans", fill: p.ink2, anchor: "end" });
    // Every fifth line is ruled a little darker, so the eye keeps its place across.
    svg += hairline(L, y + 16, R, p.rule, 1, (row.rank % 5 === 0) ? .3 : .09) + "</g>";
  });
  if (page.isLast) {
    const rule = REGISTER_LAYOUT.firstRow + (page.rows.length - 1) * REGISTER_LAYOUT.pitch + 18, y = rule + 60;
    svg += hairline(L, rule, R, p.rule, 2.2, .75);
    svg += `<g data-role="register-total">` + text(`All ${page.total} managers`, cols.name, y, size, { face: "sansSemibold", fill: p.ink })
      + text(ownership.latest.shares.toLocaleString("en-US"), cols.shares, y, size, { face: "sansBold", fill: p.ink, anchor: "end" })
      + text(`${ownership.latest.pct?.toFixed(2)}%`, cols.pct, y, size, { face: "sansBold", fill: p.ink, anchor: "end" }) + "</g>";
  }
  return svg;
}
