/**
 * The Antimony page's bundled price history (src/shared/data/antimony/antimonyPrices.json),
 * assembled from the reviewed evidence files beside this script. Every series
 * keeps its own product, basis and publisher: nothing is interpolated, spliced
 * or adjusted. Values are USD per metric ton (USD/lb × 2,204.62262).
 *
 *   node scripts/research/market/antimony/build-antimony-prices.mjs [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const output = join(repo, "src/shared/data/antimony/antimonyPrices.json");
const { values: args } = parseArgs({ options: { check: { type: "boolean", default: false } } });
const evidence = (name) => JSON.parse(readFileSync(join(here, "evidence", name), "utf8"));
const LB_PER_T = 2204.62262;
const THIN_KG = 10_000;
const round = (value) => Math.round(value * 100) / 100;
const need = (test, message) => { if (!test) throw new Error(message); };

const ds140 = evidence("usgs-ds140-antimony.json");
const mcs = evidence("usgs-mcs-antimony.json");
const census = evidence("census-8110100000.json");
const dealer = evidence("usbm-new-york-monthly.json");
const quarterly = evidence("usgs-mis-quarterly.json");
const cpi = evidence("cpi-u.json");
const book = JSON.parse(readFileSync(join(repo, "src/shared/data/financial-book/editions/2026/antimony-prices.json"), "utf8"));

const series = {
  dealer: {
    label: "New York · monthly", short: "NY", cadence: "Monthly",
    product: "Antimony metal: Chinese brands, duty paid (1929–34); American brands (1935–46)", basis: "Average monthly quoted price, prompt delivery at New York, compiled from Metal Statistics and American Metal Market",
    publisher: "U.S. Bureau of Mines Minerals Yearbook, 1937–1946 editions", sourceUrl: "https://archive.org/details/pub_usgov-minerals-yearbook_1946",
  },
  quarterly: {
    label: "NY dealer · quarterly", short: "Dealer", cadence: "Quarterly",
    product: "Antimony metal, 99.5–99.6% Sb", basis: "Platts Metals Week New York dealer price, c.i.f. U.S. ports; quarterly average",
    publisher: "USGS Mineral Industry Surveys (archived editions)", sourceUrl: "https://webarchive.library.unt.edu/web/20090506215105/http:/minerals.usgs.gov/minerals/pubs/commodity/antimony/",
  },
  census: {
    label: "Import value · monthly", short: "Import", cadence: "Monthly",
    product: "Unwrought antimony; powders (HTS 8110.10.0000)", basis: "Customs value ÷ quantity, imports for consumption. Excludes duty, freight and insurance; a proxy, not a spot price",
    publisher: "U.S. Census Bureau", sourceUrl: census.sourcePage,
  },
  market: {
    label: "Market prices", short: "Market", cadence: "Point",
    product: "Antimony metal", basis: "Argus monthly averages (minimum 99.65%, CIF) republished by the USGS, and dated Rotterdam prices disclosed in filings",
    publisher: "USGS / SEC filings", sourceUrl: "https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-antimony.pdf",
  },
  mcs: {
    label: "USGS annual average", short: "Annual", cadence: "Annual",
    product: mcs.product, basis: mcs.basis, publisher: "USGS Mineral Commodity Summaries", sourceUrl: "https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-antimony.pdf",
  },
  ds140: {
    label: "Unit value · annual", short: "USGS", cadence: "Annual",
    product: "Antimony, contained metal", basis: "Value of U.S. apparent consumption ÷ quantity (USGS Data Series 140); a unit value, not a quoted price",
    publisher: "USGS Data Series 140", sourceUrl: ds140.landingUrl,
  },
};

const rows = [];
const add = (row) => { need(Number.isFinite(row.v) && row.v > 0, `${row.s} ${row.d}: bad value`); rows.push(row); };

for (const row of ds140.rows) add({ s: "ds140", d: String(row.year), v: round(row.usdPerT) });
for (const row of mcs.rows) add({ s: "mcs", d: String(row.year), v: round(row.usdPerT), u: row.sourceUrl, n: row.estimate ? "Argus CIF · estimate" : "Argus CIF" });
for (const row of census.rows) {
  if (row.quantityKg <= 0 || row.valueUsd <= 0) continue;
  const tonnes = row.quantityKg / 1000;
  // Rows link the Census data-products page: the monthly archive itself is a large ZIP (its URL stays in the evidence file).
  add({ s: "census", d: row.month, v: round(row.valueUsd / row.quantityKg * 1000), q: Math.round(tonnes * 10) / 10, ...(row.quantityKg < THIN_KG ? { thin: true } : {}) });
}
for (const row of dealer.rows) {
  need(/^\d{4}-\d{2}$/.test(row.month), `dealer ${row.month}: not a month`);
  const brand = row.series === "american" ? "American brands" : "Chinese brands, duty paid";
  add({ s: "dealer", d: row.month, v: round(row.usdPerLb * LB_PER_T), u: row.sourceUrl, n: brand });
}
for (const row of quarterly.rows) {
  need(/^\d{4}-Q[1-4]$/.test(row.quarter), `quarterly ${row.quarter}: not a quarter`);
  add({ s: "quarterly", d: row.quarter, v: round(row.usdPerLb * LB_PER_T), u: row.sourceUrl.replace(/^http:\/\/web\.archive\.org/, "https://web.archive.org"), n: "Platts New York" });
}
for (const row of book.discrete) {
  add({ s: "market", d: row.precision === "month" ? row.date.slice(0, 7) : row.date, v: round(row.usdPerLb * LB_PER_T), u: row.sourceUrl, n: row.kind === "rotterdam-point" ? "Rotterdam" : "Argus CIF" });
}

/* Real price: each row restated in dollars of the latest CPI month. A year uses
   its twelve-month average (the rescaled pre-1913 annual index before 1913),
   a quarter its three months, a month or a day its month. */
const cpiMean = (months) => {
  const values = months.map((month) => cpi.monthly[month]);
  need(values.every((value) => Number.isFinite(value)), `CPI missing for ${months[0]}…`);
  return values.reduce((sum, value) => sum + value, 0) / values.length;
};
const pad = (year, month) => `${year}-${String(month).padStart(2, "0")}`;
function cpiFor(date) {
  const year = Number(date.slice(0, 4));
  if (/^\d{4}$/.test(date)) return year < 1913 ? cpi.annualBefore1913[year] : cpiMean(Array.from({ length: 12 }, (_, index) => pad(year, index + 1)));
  const quarter = /^\d{4}-Q([1-4])$/.exec(date);
  if (quarter) return cpiMean([1, 2, 3].map((offset) => pad(year, (Number(quarter[1]) - 1) * 3 + offset)));
  return cpiMean([date.slice(0, 7)]);
}
const cpiLatest = cpi.monthly[cpi.latestMonth];
for (const row of rows) {
  const index = cpiFor(row.d);
  need(Number.isFinite(index) && index > 0, `${row.s} ${row.d}: no CPI`);
  row.r = round(row.v * cpiLatest / index);
}

const seen = new Set();
for (const row of rows) { const key = `${row.s}|${row.d}`; need(!seen.has(key), `duplicate ${key}`); seen.add(key); }
rows.sort((a, b) => a.d.localeCompare(b.d) || a.s.localeCompare(b.s));
const used = Object.fromEntries(Object.entries(series).filter(([id]) => rows.some((row) => row.s === id)));
const latestInput = [census.rows.at(-1)?.retrieved, ds140.retrieved].filter(Boolean).sort().at(-1);

const text = `${JSON.stringify({
  schemaVersion: 1,
  retrieved: latestInput,
  unit: "USD per metric ton",
  conversion: "USD per pound × 2,204.62262",
  thinImportTonnes: THIN_KG / 1000,
  realBase: cpi.latestMonth,
  realBefore1913: cpi.before1913.note,
  realEstimatedMonths: Object.keys(cpi.estimated),
  series: used,
  events: book.trade.exportControls.map((event) => ({ date: event.date, label: event.short, text: event.text, sourceUrl: event.source.url })),
  rows,
}, null, 0).replace(/},{"s"/g, '},\n{"s"')}\n`;

if (args.check) {
  need(readFileSync(output, "utf8").replace(/\r\n/g, "\n") === text, "antimonyPrices.json differs from the evidence files. Rebuild it.");
  console.log("antimonyPrices.json is current");
} else {
  writeFileSync(output, text);
  const count = (id) => rows.filter((row) => row.s === id).length;
  console.log(Object.keys(used).map((id) => `${id} ${count(id)}`).join(", "), `| ${rows[0].d} → ${rows.at(-1).d}`);
}
