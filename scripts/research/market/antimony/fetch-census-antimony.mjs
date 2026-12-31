/**
 * U.S. imports for consumption of unwrought antimony and powders (HTS
 * 8110.10.0000), month by month, from the Census Bureau's public bulk
 * merchandise-trade archives. Customs value ÷ quantity is a monthly import
 * unit value: a proxy for the metal price, never a spot assessment.
 *
 * Months already in the evidence file are kept; only missing months are
 * fetched. Archives that do not exist yet (the newest months) are skipped.
 *
 *   node scripts/research/market/antimony/fetch-census-antimony.mjs [--from 2013-01] [--to 2026-12] [--refresh]
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { remoteZipText } from "./census-zip.mjs";

const HTS = "8110100000";
const here = dirname(fileURLToPath(import.meta.url));
const output = join(here, "evidence", "census-8110100000.json");
const { values: args } = parseArgs({ options: {
  from: { type: "string", default: "2013-01" }, to: { type: "string", default: new Date().toISOString().slice(0, 7) }, refresh: { type: "boolean", default: false },
} });

const archiveUrl = (year, month) => `https://www.census.gov/trade/downloads/${year}/Merch/im_m/IMDB${String(year).slice(-2)}${String(month).padStart(2, "0")}.ZIP`;
const num = (line, start, end) => {
  const value = Number(line.slice(start, end).trim() || "0");
  if (!Number.isFinite(value)) throw new Error(`Bad number ${line.slice(start, end)}`);
  return value;
};

function months(from, to) {
  const out = [];
  let [year, month] = from.split("-").map(Number);
  const [endYear, endMonth] = to.split("-").map(Number);
  while (year < endYear || (year === endYear && month <= endMonth)) {
    out.push({ year, month });
    if (++month === 13) { year++; month = 1; }
  }
  return out;
}

const existing = existsSync(output) && !args.refresh ? JSON.parse(readFileSync(output, "utf8")).rows : [];
const byMonth = new Map(existing.map((row) => [row.month, row]));
const retrieved = new Date().toISOString().slice(0, 10);
const skipped = [];

for (const { year, month } of months(args.from, args.to)) {
  const key = `${year}-${String(month).padStart(2, "0")}`;
  if (byMonth.has(key)) continue;
  const url = archiveUrl(year, month);
  const text = await remoteZipText(url, "IMP_COMM.TXT");
  if (text === null) { skipped.push(`${key}: archive not published`); continue; }
  const line = text.split(/\r?\n/).find((candidate) => candidate.startsWith(HTS));
  if (!line) { skipped.push(`${key}: HTS ${HTS} not in IMP_COMM.TXT`); continue; }
  if (num(line, 66, 70) !== year || num(line, 70, 72) !== month) throw new Error(`${key}: row is dated ${line.slice(66, 72)}`);
  if (line.slice(60, 63).trim() !== "KG") throw new Error(`${key}: quantity unit is ${line.slice(60, 63)}`);
  const quantityKg = num(line, 87, 102), valueUsd = num(line, 117, 132), lineItems = num(line, 72, 87);
  byMonth.set(key, { month: key, valueUsd, quantityKg, lineItems, sourceUrl: url, retrieved });
  process.stdout.write(`${key} ${quantityKg > 0 ? (valueUsd / quantityKg * 1000).toFixed(0) : "—"}  `);
}

const rows = [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify({
  hts: HTS,
  description: "Antimony, unwrought; powders",
  measure: "Imports for consumption: monthly customs value (USD, excludes duty, freight, insurance) and quantity (kg)",
  sourcePage: "https://www.census.gov/foreign-trade/data/dataproducts.html",
  rows,
}, null, 1)}\n`);
console.log(`\n${rows.length} months (${rows[0]?.month} → ${rows.at(-1)?.month}); skipped ${skipped.length}`);
for (const item of skipped) console.log(`  ${item}`);
