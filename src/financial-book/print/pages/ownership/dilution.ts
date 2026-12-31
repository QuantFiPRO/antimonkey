import { buildBridgeModel, buildDilutionModel, formatSignedPercent, longDate, quarterLabel, signed } from "../../../edition/content/research/research";
import { hairline, label, text } from "../../svg";
import { measureText } from "../../typeset";
import { titleBlock, titleRuleY, type PageContext } from "../common";
import { quarterlyPanel } from "../markets/charts";
import { keyFigureRow } from "../company/statements";
import { figureTable, rightColumns } from "../company/tables";
import { BOOK_EDITION } from "../../../../shared/data/financial-book/schema/edition";
import quarterCloses from "../../../../shared/data/financial-book/editions/2026/quarter-closes.json";

const millions = (value: number) => `${(value / 1e6).toFixed(2)}M`;
const shares = (value: number) => Math.round(value).toLocaleString("en-US");
const signedShares = (value: number) => signed(value, shares(Math.abs(value)));
const yearQuarter = (quarter: string) => ({ year: Number(quarter.slice(3)), quarter: Number(quarter[1]) });

/** Quarter-end estimates pair filed shares with the last available session close. */
export function marketCapGrowth() {
  const points = quarterCloses.closes.map(close => {
    const quarter = BOOK_EDITION.dilution.quarters.find(item => item.periodEnd === close.periodEnd);
    if (!quarter || quarter.splitSuspect || close.close <= 0) throw new Error(`Missing comparable share basis for ${close.periodEnd}`);
    return { ...close, shares: quarter.sharesEnd, cap: quarter.sharesEnd * close.close };
  });
  const base = points[0];
  return points.map(point => ({ ...point, capGrowth: (point.cap / base.cap - 1) * 100, shareGrowth: (point.shares / base.shares - 1) * 100 }));
}

function marketCapChart(context: PageContext) {
  const { column, p } = context, points = marketCapGrowth();
  const x0 = column.left + 200, x1 = column.right - 45, top = 760, bottom = 1260;
  const ceiling = Math.ceil(Math.max(...points.map(point => point.capGrowth), 1) / 1000) * 1000;
  const x = (index: number) => x0 + (x1 - x0) * index / (points.length - 1);
  const y = (value: number) => bottom - value / ceiling * (bottom - top);
  let svg = `<g id="market-cap-share-growth" aria-label="Market capitalization and shares outstanding growth since December 2023">`;
  svg += text("Market cap vs. shares", column.left, 610, 75, { face: "serif", fill: p.ink });
  svg += label("Change since Dec 2023 · quarter ends", column.right, 690, 38, p.ink3, "end", 3);
  for (let tick = 0; tick <= ceiling; tick += 1000) {
    svg += hairline(x0, y(tick), x1, p.rule, tick === 0 ? 2 : 1, tick === 0 ? .7 : .18);
    svg += text(`${(tick / 1000).toFixed(0)}k%`, x0 - 24, y(tick) + 17, 45, { face: "sans", fill: p.ink3, anchor: "end" });
  }
  for (const [key, color] of [["capGrowth", p.brand], ["shareGrowth", p.barStrong]] as const) {
    svg += `<polyline data-series="${key}" fill="none" stroke="${color}" stroke-width="8" points="${points.map((point, index) => `${x(index).toFixed(1)},${y(point[key]).toFixed(1)}`).join(" ")}"/>`;
    points.forEach((point, index) => { svg += `<circle cx="${x(index).toFixed(1)}" cy="${y(point[key]).toFixed(1)}" r="9" fill="${color}"/>`; });
  }
  for (const index of [0, 4, 8, points.length - 1]) svg += text(points[index].periodEnd.slice(0, 7), x(index), bottom + 65, 45, { face: "sans", fill: p.ink2, anchor: index === 0 ? "start" : index === points.length - 1 ? "end" : "middle" });
  const last = points[points.length - 1];
  svg += text(`Market cap +${Math.round(last.capGrowth).toLocaleString("en-US")}%`, column.left, 1410, 53, { face: "sansSemibold", fill: p.brand });
  svg += text(`Shares +${Math.round(last.shareGrowth)}%`, column.right, 1410, 53, { face: "sansSemibold", fill: p.ink2, anchor: "end" });
  svg += text("Estimated cap = quarter-end shares × last session close; SEC / Yahoo.", column.left, 1480, 40, { face: "sans", fill: p.ink3 });
  return svg + "</g>";
}

/**
 * Dilution: the common share count over five years, the latest quarterly
 * and annual rates, and each quarter's own rate. QuantFiPRO's aligned SEC
 * series, unchanged; split-sized steps would suppress a rate rather than print it.
 */
export function dilutionPage(context: PageContext) {
  const { p } = context;
  const model = buildDilutionModel();
  const { latest, threeYearsAgo } = model;
  const yearAgo = model.chart[model.chart.length - 5] ?? null;
  let svg = titleBlock(context, "Dilution", "Shares of common stock", { rule: true });
  const figures = keyFigureRow(context, titleRuleY(context, "Dilution", "Shares of common stock"), [
    { label: "Outstanding", value: millions(latest.sharesEnd), change: longDate(latest.periodEnd), basis: "" },
    { label: "Q/Q dilution", value: formatSignedPercent(latest.qoqPct, 2), change: latest.netChange === null ? "—" : `${signed(latest.netChange, millions(Math.abs(latest.netChange)))}`, basis: "shares" },
    { label: "Y/Y dilution", value: formatSignedPercent(latest.yoyPct, 2), change: yearAgo ? `${signed(latest.sharesEnd - yearAgo.sharesEnd, millions(Math.abs(latest.sharesEnd - yearAgo.sharesEnd)))}` : "—", basis: "shares" },
    { label: "3-year dilution", value: formatSignedPercent(model.threeYear, 1), change: threeYearsAgo ? `since ${quarterLabel(threeYearsAgo.quarter)}` : "—", basis: "" },
  ]);
  svg += figures.svg;
  const bars = model.chart.map((quarter) => ({ ...yearQuarter(quarter.quarter), value: quarter.sharesEnd }));
  const first = 0, last = bars.length - 1, yearAgoIndex = bars.length - 5;
  svg += quarterlyPanel(context, {
    top: figures.bottom + 200, height: 1080, title: "Shares outstanding, millions", bars,
    positive: p.bar, negative: p.bar, strong: p.ink, labelled: [last, yearAgoIndex, first], emphasis: [],
    format: (value) => (value / 1e6).toFixed(1), axis: (value) => String(Math.round(value / 1e6)), ticks: 3,
  });
  svg += quarterlyPanel(context, {
    top: figures.bottom + 1560, height: 600, title: "Quarterly dilution, %",
    bars: model.chart.map((quarter) => ({ ...yearQuarter(quarter.quarter), value: quarter.qoqPct })),
    positive: p.bar, negative: p.loss, strong: p.ink,
    format: (value) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}%`, axis: (value) => `${Math.round(value)}%`, ticks: 3,
  });
  return svg;
}

const shortQuarterLabel = (quarter: string) => `Q${quarter[1]} ’${quarter.slice(5)}`;
const netMillions = (value: number) => value === 0 ? "0" : signed(value, (Math.abs(value) / 1e6).toFixed(1));

/**
 * How the share count reached its latest figure: a staircase from the start
 * of the ledger window through each quarter's net change to the latest count,
 * over a zoomed share axis, then each quarter's bridge as a ledger whose last
 * line is the latest count. Treasury additions and any buybacks are already
 * inside the treasury and retirement steps; nothing is counted twice. The axis
 * break is drawn on the two truncated end bars.
 */
export function shareBridgePage(context: PageContext) {
  const { p, column } = context;
  const model = buildBridgeModel();
  const { latest } = model;
  const first = model.table[0];
  let svg = titleBlock(context, "Share Bridge", "Shares outstanding", { rule: true });
  svg += marketCapChart(context);

  // Staircase: the window's opening count, one step per quarter, the latest count.
  const start = first.sharesBegin ?? first.sharesEnd;
  const steps = model.table.map((quarter) => ({ quarter: quarter.quarter, net: quarter.sharesEnd - (quarter.sharesBegin ?? quarter.sharesEnd), end: quarter.sharesEnd }));
  const levels = [start, ...steps.map((step) => step.end)];
  const low = Math.min(...levels), high = Math.max(...levels);
  // A zoomed share axis: the bridge's own range, never from zero, so each step reads.
  const axis = zoomedTicks(low - (high - low) * .18, high + (high - low) * .08, 5);
  const floor = axis.low;
  const plotTop = 1630, plotBottom = 2010, plotLeft = column.left + 150, plotRight = column.right;
  const y = (value: number) => plotBottom - (value - floor) / (axis.high - floor) * (plotBottom - plotTop);
  svg += label("Share bridge · millions", column.left, 1570, 38, p.ink3, "start", 5);
  for (const tick of axis.ticks) {
    svg += hairline(plotLeft, y(tick), plotRight, p.rule, 1.2, .16);
    svg += text((tick / 1e6).toFixed(axis.step % 1e6 ? 1 : 0), plotLeft - 26, y(tick) + 20, 54, { face: "sans", fill: p.ink3, anchor: "end" });
  }
  // The two totals take wider slots for their dates.
  const weights = [1.55, ...steps.map(() => 1), 1.55];
  const unit = (plotRight - plotLeft) / weights.reduce((sum, weight) => sum + weight, 0);
  const centres = weights.map((weight, index) => plotLeft + unit * (weights.slice(0, index).reduce((sum, value) => sum + value, 0) + weight / 2));
  const barWidth = Math.min(118, unit * .62), totalWidth = Math.min(190, unit * 1.55 * .62);
  const columns = [
    { kind: "start" as const, from: floor, to: start, name: [longDate(previousEnd(first.periodEnd)).replace(/, \d{4}$/, ""), previousEnd(first.periodEnd).slice(0, 4)] },
    ...steps.map((step, index) => ({ kind: "step" as const, from: levels[index], to: levels[index + 1], name: [shortQuarterLabel(step.quarter)] })),
    { kind: "end" as const, from: floor, to: latest.sharesEnd, name: [longDate(latest.periodEnd).replace(/, \d{4}$/, ""), latest.periodEnd.slice(0, 4)] },
  ];
  columns.forEach((entry, index) => {
    const centre = centres[index], total = entry.kind !== "step", width = total ? totalWidth : barWidth;
    const top = y(Math.max(entry.from, entry.to)), bottom = y(Math.min(entry.from, entry.to));
    const fill = entry.kind === "end" ? p.barStrong : entry.kind === "start" ? "#8d99a3" : entry.to < entry.from ? p.loss : p.bar;
    svg += `<rect x="${(centre - width / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${Math.max(3, bottom - top).toFixed(1)}" fill="${fill}" data-bridge="${entry.kind}"/>`;
    if (total) svg += `<path d="M${centre - width / 2 - 12} ${plotBottom - 30}l${width + 24} -20M${centre - width / 2 - 12} ${plotBottom - 12}l${width + 24} -20" stroke="${p.paper}" stroke-width="10"/>`;
    // A faint run from each step to the next keeps the stair continuous.
    if (index < columns.length - 1) {
      const nextWidth = index + 1 === columns.length - 1 ? totalWidth : barWidth;
      svg += `<path d="M${(centre + width / 2).toFixed(1)} ${y(entry.to).toFixed(1)}H${(centres[index + 1] - nextWidth / 2).toFixed(1)}" stroke="${p.ink3}" stroke-width="2" stroke-dasharray="5 7" opacity=".7"/>`;
    }
    const value = total ? (entry.to / 1e6).toFixed(2) : netMillions(entry.to - entry.from);
    svg += text(value, centre, top - 26, total ? 54 : 46, { face: total ? "sansBold" : "sansSemibold", fill: entry.kind === "end" ? p.ink : p.ink2, anchor: "middle", attributes: total ? "" : 'data-role="bridge-step"' });
    entry.name.forEach((line, row) => {
      svg += text(line, centre, plotBottom + 76 + row * 56, row ? 44 : 48, { face: total && !row ? "sansSemibold" : "sans", fill: row ? p.ink3 : p.ink, anchor: "middle" });
    });
  });
  svg += hairline(plotLeft, plotBottom, plotRight, p.rule, 3, .85);

  // Issuance by source, as the filer tags it: shares where tagged, otherwise dollars.
  let rowY = plotBottom + 205;
  if (latest.issuance.length) {
    svg += label(`Issuance by source · ${quarterLabel(latest.quarter)}`, column.left, rowY, 38, p.ink3, "start", 5);
    rowY += 72;
    for (const source of latest.issuance) {
      svg += text(source.label, column.left, rowY, 56, { face: "sans", fill: p.ink });
      const value = source.shares !== null ? `${shares(source.shares)} shares` : `$${((source.value ?? 0) / 1e6).toFixed(2)}M`;
      svg += text(value, column.right, rowY, 56, { face: "sans", fill: p.ink2, anchor: "end" });
      svg += hairline(column.left, rowY + 28, column.right, p.rule, 1, .14);
      rowY += 66;
    }
  }

  // Each quarter's bridge; the last line is the latest count.
  const headings: Record<string, string> = { grossIssued: "Issued", retired: "Retired", treasuryDelta: "Treasury", residual: "Residual" };
  const ledgerColumns = rightColumns(column.right, ["Beginning", ...model.columns.map((key) => headings[key]), "Outstanding"], 300, 26);
  const table = figureTable(context, {
    top: rowY + 100, columns: ledgerColumns, rowPitch: 75, figureSize: 46, labelSize: 48, headingSize: 40,
    rows: model.table.map((quarter) => ({
      key: quarter.quarter, label: quarterLabel(quarter.quarter), strong: quarter === latest, band: quarter === latest,
      cells: [
        quarter.sharesBegin === null ? "—" : shares(quarter.sharesBegin),
        ...model.columns.map((key) => {
          const value = quarter[key] ?? 0;
          // Treasury additions reduce the count; the ledger prints the signed effect.
          const effect = key === "retired" || key === "treasuryDelta" ? -value : value;
          return effect === 0 ? "—" : signedShares(effect);
        }),
        shares(quarter.sharesEnd),
      ],
    })),
  });
  svg += table.svg;
  // The latest count, marked where the ledger ends.
  const lastColumn = ledgerColumns[ledgerColumns.length - 1], latestValue = shares(latest.sharesEnd);
  const latestWidth = measureText(latestValue, 46, "sansBold");
  svg += `<g data-role="latest-outstanding"><path d="M${(lastColumn.right - latestWidth).toFixed(1)} ${(table.bottom - 14).toFixed(1)}H${lastColumn.right}" stroke="${p.brand}" stroke-width="4"/>`
    + label(`Latest · ${longDate(latest.periodEnd)}`, lastColumn.right, table.bottom + 56, 32, p.brand, "end", 4) + "</g>";
  // QuantFiPRO classifies the reacquisitions as equity-award settlement; the 10-Q describes them as such.
  const note = model.programRepurchases === 0 && model.treasuryClass === "equity_comp" ? "Treasury additions settled employee equity awards; no repurchase-program purchases are included." : "";
  if (note) svg += text(note, column.left, Math.min(3360, table.bottom + 150), 40, { face: "sans", fill: p.ink3 });
  return svg;
}

/** Round ticks of 1, 2, 2.5 or 5 × 10ⁿ spanning a range that need not include zero. */
function zoomedTicks(minimum: number, maximum: number, target = 4) {
  const raw = Math.max(1, (maximum - minimum) / target);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= raw) ?? 10 * power;
  const low = Math.floor(minimum / step) * step, high = Math.ceil(maximum / step) * step;
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(value);
  return { ticks, low, high, step };
}

function previousEnd(periodEnd: string) {
  const date = new Date(`${periodEnd}T00:00:00Z`);
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 2, 0));
  return end.toISOString().slice(0, 10);
}
