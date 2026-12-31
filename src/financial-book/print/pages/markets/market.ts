import { antimonyMarketSnapshot, marketFactDisplay } from "../../../../shared/data/financial-book/market/market";
import type { AntimonyMarketFact } from "../../../../shared/data/financial-book/market/marketSchema";
import { hairline, label, paragraph, text } from "../../svg";
import { TYPE } from "../../theme";
import { CONTENT_START, titleBlock, type PageContext } from "../common";
import { controlTreemap, mineTiles, stageBars } from "./controlView";
import { SUPPLY_CONTROL } from "../../../../shared/data/financial-book/market/supplyControl";
import { measureText } from "../../typeset";

const market = antimonyMarketSnapshot;
/** USGS marks estimates with "e"; the mark stays attached to the printed number. */
const display = (fact: AntimonyMarketFact) => fact.status === "published-number" ? `${marketFactDisplay(fact)}${fact.estimated ? "e" : ""}` : marketFactDisplay(fact);

/**
 * Foreign adversaries as designated by the U.S. Department of Commerce
 * (15 CFR 791.4): China (including Hong Kong), Cuba, Iran, North Korea, Russia
 * and the Maduro regime in Venezuela. They print in red wherever named.
 */
export const FOREIGN_ADVERSARIES: ReadonlySet<string> = new Set(["CN", "HK", "CU", "IR", "KP", "RU", "VE"]);
const ADVERSARY_NAMES: ReadonlySet<string> = new Set(["China", "Hong Kong", "Cuba", "Iran", "North Korea", "Russia", "Venezuela"]);
export const isForeignAdversary = (isoCodeOrName: string) => FOREIGN_ADVERSARIES.has(isoCodeOrName) || ADVERSARY_NAMES.has(isoCodeOrName);
export const ADVERSARY_BAR = "#b3463d";

/** A one-line key: the estimate mark and the adversary colour, only when used. */
function marketKey(context: PageContext, y: number, options: { estimates: boolean; adversaries: boolean }) {
  const { column, p } = context;
  let svg = "", x = column.left;
  if (options.adversaries) {
    svg += `<rect x="${x}" y="${y - 34}" width="34" height="34" fill="${ADVERSARY_BAR}"/>`;
    svg += text("Foreign adversary (15 CFR 791.4)", x + 54, y, 50, { face: "sans", fill: p.ink3 });
    x += 960;
  }
  if (options.estimates) svg += text("e  USGS estimate", x, y, 50, { face: "sans", fill: p.ink3 });
  return svg;
}

/** Horizontal ranking: country, bar, exact value; withheld and zero rows stay explicit. */
function rankedBars(context: PageContext, top: number, rows: readonly { name: string; isoCode: string; fact: AntimonyMarketFact; secondary?: string; note?: string }[], options: { barLeft: number; barRight: number; valueRight: number; secondaryRight?: number; pitch: number }) {
  const { column, p } = context;
  const maximum = Math.max(1, ...rows.map((row) => row.fact.value ?? 0));
  let svg = "", y = top;
  rows.forEach((row, index) => {
    const value = row.fact.value;
    const adversary = isForeignAdversary(row.isoCode);
    svg += text(`${row.name}${row.note ?? ""}`, column.left, y, 72, { face: index === 0 || adversary ? "sansSemibold" : "sans", fill: adversary ? p.accent : p.ink, attributes: adversary ? 'data-adversary="true"' : "" });
    if (value !== null && value > 0) {
      const width = Math.max(6, value / maximum * (options.barRight - options.barLeft));
      svg += `<rect x="${options.barLeft}" y="${y - 50}" width="${width.toFixed(1)}" height="58" fill="${adversary ? ADVERSARY_BAR : index === 0 ? p.barStrong : p.bar}" data-country="${row.name}"/>`;
    } else {
      svg += `<path d="M${options.barLeft} ${y - 21}h70" stroke="${p.ink3}" stroke-width="3" opacity=".6"/>`;
    }
    svg += text(display(row.fact), options.valueRight, y, 72, { face: row.fact.status === "published-number" ? "sansBold" : "serifItalic", fill: row.fact.status === "published-number" ? p.ink : p.ink2, anchor: "end" });
    if (row.secondary !== undefined && options.secondaryRight) svg += text(row.secondary, options.secondaryRight, y, 64, { face: "sans", fill: p.ink3, anchor: "end" });
    svg += hairline(column.left, y + 36, column.right, p.rule, 1.1, .16);
    y += options.pitch;
  });
  return { svg, bottom: y - options.pitch };
}

export function productionPage(context: PageContext) {
  const { column, p } = context;
  let svg = titleBlock(context, "World Mine Production", "Tonnes of contained antimony");
  const countries = [...market.worldMine.countries].sort((a, b) => (b.production2025.value ?? -1) - (a.production2025.value ?? -1) || a.country.localeCompare(b.country));
  const published = countries.filter((country) => country.production2025.status === "published-number");
  const withheld = countries.filter((country) => country.production2025.status !== "published-number");
  const rows = [...published, ...withheld].map((country) => ({ name: country.country, isoCode: country.isoCode, fact: country.production2025, secondary: display(country.production2024), note: country.isoCode === "US" ? "*" : "" }));
  const head = CONTENT_START + 120;
  svg += label("Country", column.left, head, 46, p.ink3, "start", 5) + label(String(market.estimatedProductionYear), column.right - 340, head, 46, p.ink2, "end", 5) + label(String(market.estimatedProductionYear - 1), column.right, head, 46, p.ink3, "end", 5);
  svg += hairline(column.left, head + 40, column.right, p.rule, 3, .85);
  const bars = rankedBars(context, head + 150, rows, { barLeft: column.left + 600, barRight: column.right - 660, valueRight: column.right - 340, secondaryRight: column.right, pitch: 118 });
  svg += bars.svg;
  const totalY = bars.bottom + 150;
  svg += hairline(column.left, totalY - 100, column.right, p.rule, 2.4, .7);
  svg += text("World total", column.left, totalY, 74, { face: "sansSemibold", fill: p.ink }) + text(display(market.worldMine.total2025), column.right - 340, totalY, 74, { face: "sansBold", fill: p.ink, anchor: "end" }) + text(display(market.worldMine.total2024), column.right, totalY, 66, { face: "sans", fill: p.ink3, anchor: "end" });
  const us = market.worldMine.countries.find((country) => country.isoCode === "US");
  const note = paragraph(`* ${us?.production2025.note ?? "United States production is withheld; withheld does not mean zero."} Excluded from the world total.`, column.left, totalY + 140, column.width, TYPE.note, 76, { face: "sans", fill: p.ink3 });
  svg += note.svg;
  svg += marketKey(context, 3330, { estimates: true, adversaries: rows.some((row) => isForeignAdversary(row.isoCode)) });
  return svg;
}

export function reservesPage(context: PageContext) {
  const { column, p } = context;
  let svg = titleBlock(context, "Reserves", "Tonnes of contained antimony");
  const countries = [...market.worldMine.countries].filter((country) => country.reserves.status === "published-number" && (country.reserves.value ?? 0) > 0)
    .sort((a, b) => (b.reserves.value ?? 0) - (a.reserves.value ?? 0));
  const marks: Record<string, string> = { US: "¹", AU: "²" };
  const head = CONTENT_START + 160;
  svg += hairline(column.left, head, column.right, p.rule, 3, .85);
  const bars = rankedBars(context, head + 120, countries.map((country) => ({ name: country.country, isoCode: country.isoCode, fact: country.reserves, note: marks[country.isoCode] ?? "" })), { barLeft: column.left + 600, barRight: column.right - 440, valueRight: column.right, pitch: 118 });
  svg += bars.svg;
  const unavailable = market.worldMine.countries.filter((country) => country.reserves.status !== "published-number").map((country) => country.country);
  let y = bars.bottom + 150;
  svg += hairline(column.left, y - 100, column.right, p.rule, 2.4, .7);
  svg += text("World reserves", column.left, y, 74, { face: "sansSemibold", fill: p.ink }) + text(display(market.worldMine.reserves), column.right, y, 74, { face: "sansBold", fill: p.ink, anchor: "end" });
  y += 150;
  const notes = [
    `¹ ${market.worldMine.countries.find((country) => country.isoCode === "US")?.reserves.note ?? ""}`,
    `² ${market.worldMine.countries.find((country) => country.isoCode === "AU")?.reserves.note ?? ""}`,
    `World reserves are a lower bound. Not available: ${unavailable.join(", ")}.`,
  ];
  for (const entry of notes) {
    const block = paragraph(entry, column.left, y, column.width, TYPE.note, 76, { face: "sans", fill: p.ink3 });
    svg += block.svg; y = block.bottom + 96;
  }
  svg += marketKey(context, 3330, { estimates: false, adversaries: countries.some((country) => isForeignAdversary(country.isoCode)) });
  return svg;
}

export function unitedStatesPage(context: PageContext) {
  const { column, p } = context;
  let svg = titleBlock(context, "Who Controls Supply", "Tonnes unless noted", { rule: true });
  // Who mines it: USGS 2025 output by country, tiles sized by tonnes.
  let y = CONTENT_START + 150;
  svg += text(`Who mines it, ${market.estimatedProductionYear}`, column.left - 3, y, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  const { tiles, minor } = mineTiles(isForeignAdversary);
  svg += controlTreemap(context, tiles, { x: column.left, y: y + 70, w: column.width, h: 820 }, ADVERSARY_BAR);
  y += 70 + 820 + 90;
  let x = column.left;
  svg += text("Others:", x, y, 46, { face: "sans", fill: p.ink3 });
  x += 200;
  for (const country of minor) {
    const piece = `${country.name} ${marketFactDisplay(country.fact)}${country.fact.estimated ? "e" : ""}`, width = measureText(piece, 46, "sans");
    if (x + width > column.right) { x = column.left + 200; y += 66; }
    svg += text(piece, x, y, 46, { face: country.adversary ? "sansSemibold" : "sans", fill: country.adversary ? p.accent : p.ink2, attributes: country.adversary ? 'data-adversary="true"' : "" });
    x += width + 40;
  }
  y += 66;
  svg += text("U.S. output withheld by USGS; country figures are rounded estimates.", column.left, y, 46, { face: "sans", fill: p.ink3 });
  // Mining against processing, both stages from one study and one period.
  y += 210;
  svg += text(`Mining and processing, ${SUPPLY_CONTROL.period}`, column.left - 3, y, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  const stages = stageBars(context, y + 90, [{ name: "Mining", shares: SUPPLY_CONTROL.extraction }, { name: "Processing", shares: SUPPLY_CONTROL.processing }], isForeignAdversary, ADVERSARY_BAR);
  svg += stages.svg;
  svg += text("Five-year averages. Processing combines antimony metal and oxide.", column.left, stages.bottom + 60, 46, { face: "sans", fill: p.ink3 });
  // The United States: net import reliance, year by year.
  y = stages.bottom + 230;
  svg += label("U.S. net import reliance", column.left, y, 44, p.ink3, "start", 5);
  const history = market.unitedStates.history, slot = column.width / history.length;
  history.forEach((entry, index) => {
    const cx = column.left + slot * index, fact = entry.netImportReliance;
    svg += text(`${entry.year}${fact.estimated ? "e" : ""}`, cx, y + 80, 46, { face: fact.estimated ? "serifItalic" : "sans", fill: p.ink3 });
    svg += text(fact.status === "published-number" ? `${display(fact)}%` : display(fact), cx, y + 168, 76, { face: "sansBold", fill: p.ink, attributes: 'data-role="import-reliance"' });
  });
  svg += marketKey(context, 3330, { estimates: true, adversaries: true });
  return svg;
}
