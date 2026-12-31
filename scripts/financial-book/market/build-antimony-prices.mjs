/**
 * Antimony price indicators and trade facts for one Financial Book edition,
 * from QuantFiPRO's sourced critical-metals files plus the few reviewed
 * observations named below. Every series keeps its own product, delivery basis
 * and publisher; nothing is interpolated, spliced or converted into another
 * series. USD per pound is the print unit (USD per metric ton ÷ 2,204.62262).
 *
 *   node scripts/financial-book/market/build-antimony-prices.mjs [--edition 2026] [--qfp-repo ../infortheory] [--check]
 */
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const { values: args } = parseArgs({ options: {
  edition: { type: "string", default: "2026" }, "qfp-repo": { type: "string" }, check: { type: "boolean", default: false },
} });
const edition = Number(args.edition);
const qfp = resolve(repo, args["qfp-repo"] ?? "../infortheory");
const dir = join(qfp, "scripts/data-pipeline/critical-metals");
const LB_PER_T = 2204.62262;
const need = (test, message) => { if (!test) throw new Error(message); };
const sha256 = (text) => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
const perLb = (usdPerT) => Math.round(usdPerT / LB_PER_T * 10000) / 10000;
/** Printed window: three full calendar years before the edition, through its cutoff. */
const windowStart = `${edition - 3}-01-01`, cutoff = edition === 2026 ? "2026-10-14" : `${edition}-12-31`;

const files = {
  census: "census-import-unit-values-2024-2026.csv",
  mcs: "mcs-recent-seed.json",
  observations: "primary-market-observations-2019-2026.json",
};
const raw = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([key, name]) => [key, await readFile(join(dir, name), "utf8")])));

/* U.S. Census customs unit value, HTS 8110.10.0000: a monthly proxy, not a price. */
function parseCsv(text) {
  const [header, ...lines] = text.replace(/\r\n/g, "\n").split("\n").filter(Boolean);
  const split = (line) => { const out = []; let cell = "", quoted = false; for (const ch of line) { if (ch === '"') quoted = !quoted; else if (ch === "," && !quoted) { out.push(cell); cell = ""; } else cell += ch; } out.push(cell); return out; };
  const keys = split(header);
  return lines.map((line) => Object.fromEntries(split(line).map((value, index) => [keys[index], value])));
}
const census = parseCsv(raw.census).filter((row) => row.metal === "antimony" && row.hts_code === "8110100000");
const THIN_KG = 50000;
const customsProxy = census.map((row) => {
  const value = Number(row.import_value_usd), kg = Number(row.quantity_kg);
  need(Math.abs(value / kg * 1000 - Number(row.price)) < .01, `Census ${row.date}: stored unit value does not equal value ÷ quantity.`);
  return {
    month: row.date.slice(0, 7), usdPerLb: perLb(Number(row.price)), customsValueUsd: value, quantityKg: kg, lineItems: Number(row.shipment_cards),
    thin: kg < THIN_KG, sourceUrl: row.source_url, retrieved: row.retrieval_date,
  };
}).sort((a, b) => a.month.localeCompare(b.month));
need(customsProxy.length > 0, "No Census antimony rows.");

/* USGS Mineral Commodity Summaries annual average: Argus, minimum 99.65% Sb, CIF. */
const mcsSeed = JSON.parse(raw.mcs);
const mcsAntimony = mcsSeed.metals.find((metal) => metal.metal === "antimony");
need(mcsAntimony && /99\.65/.test(mcsAntimony.mcs_detail), "MCS antimony annual series missing.");
const annual = mcsAntimony.rows.map((row) => ({ year: row.year, usdPerLb: row.native, estimate: row.estimate }));

/* Discrete assessments and disclosures, as stored by QFP, with reviewed exclusions. */
const EXCLUDED = {
  "2026-02-05": "The investor-presentation figure stored for February 5, 2026 ($18.94) is the presentation's 2024 column; the dated spot value cannot be confirmed from the filing text. Excluded.",
};
const observations = JSON.parse(raw.observations).observations.filter((row) => row.metal === "antimony");
const discrete = [];
const excluded = [];
for (const row of observations) {
  if (EXCLUDED[row.date]) { excluded.push({ date: row.date, usdPerLb: row.nativeValue, source: row.sourceName, reason: EXCLUDED[row.date] }); continue; }
  need(row.nativeUnit === "usd_per_lb", `Observation ${row.date} is not in USD per pound.`);
  const usgs = /Mineral Commodity Summaries/.test(row.sourceName);
  discrete.push({
    date: row.date, precision: row.datePrecision, usdPerLb: row.nativeValue,
    kind: usgs ? "argus-month" : "rotterdam-point",
    product: usgs ? "Antimony metal, minimum 99.65% Sb" : "Antimony metal",
    basis: usgs ? "CIF; Argus Non-Ferrous Markets average monthly price, as published by USGS" : "Rotterdam, as of the stated date; company-cited price",
    publisher: row.sourceName, sourceUrl: row.sourceUrl, note: row.note ?? row.sourceNote ?? null,
  });
}
// Reviewed addition: the August 12, 2026 USAC presentation cites S&P Global Market
// Intelligence spot prices as of May 26, 2026: $37,000 per short ton, $18.50 per pound, metal only.
discrete.push({
  date: "2026-05-26", precision: "day", usdPerLb: 18.5, kind: "rotterdam-point",
  product: "Antimony metal (presentation: \"includes metal only\")", basis: "\"U.S. & Rotterdam\" spot price as of May 26, 2026, cited from S&P Global Market Intelligence",
  publisher: "United States Antimony investor presentation, August 12, 2026, slide 10",
  sourceUrl: "https://usantimony.com/wp-content/uploads/gravity_forms/5-bb2404d2e0871868d6eaff6d8ea5afba/2026/08/UAMY-Investor-Presentation_2026-0812.pdf",
  note: "Slide footnote: S&P Global Market Intelligence — Spot Prices as of May 26, 2026. Antimony (Sb): $37,000/ton ($18.50/lb).",
});
discrete.sort((a, b) => a.date.localeCompare(b.date));

/* Facing page: U.S. trade by form and China's export controls. */
const importSourcesByForm = {
  period: "2021–2024",
  source: { title: "USGS Mineral Commodity Summaries 2026, Antimony", url: "https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-antimony.pdf", publicationDate: "2026-02" },
  forms: [
    { form: "Ores and concentrates", hts: "2617.10.0000", shares: [{ country: "Mexico", percent: 86 }, { country: "Italy", percent: 9 }, { country: "Other", percent: 5 }] },
    { form: "Antimony oxide", hts: "2825.80.0000", shares: [{ country: "China", percent: 66 }, { country: "Belgium", percent: 16 }, { country: "Bolivia", percent: 6 }, { country: "France", percent: 5 }, { country: "Other", percent: 7 }] },
    { form: "Unwrought metal and powder", hts: "8110.10.0000", shares: [{ country: "China", percent: 22 }, { country: "India", percent: 22 }, { country: "Thailand", percent: 20 }, { country: "Vietnam", percent: 13 }, { country: "Other", percent: 23 }] },
  ],
};
for (const form of importSourcesByForm.forms) need(form.shares.reduce((sum, share) => sum + share.percent, 0) === 100, `${form.form} shares do not total 100%.`);
const exportControls = [
  { date: "2024-08", label: "China announces export licensing", short: "China licensing", text: "China announced export restrictions on antimony (licensing of ores, metals, oxides and related items).", source: { title: "USGS Mineral Commodity Summaries 2026, Antimony", url: "https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-antimony.pdf" } },
  { date: "2024-12-03", label: "Exports to the U.S. banned", short: "U.S. export ban", text: "MOFCOM Announcement No. 46 (2024): exports of antimony to the United States not permitted in principle.", source: { title: "MOFCOM Announcement No. 46 (2024)", url: "https://exportcontrol.mofcom.gov.cn/article/zcfg/gnzcfg/zcfggzqd/202412/1072.html" } },
  { date: "2025-11-09", label: "Ban suspended; licences still required", short: "Ban suspended", text: "MOFCOM Announcement No. 72 (2025) suspends paragraph 2 of Announcement No. 46 from November 9, 2025 to November 27, 2026. Export licensing remains.", source: { title: "MOFCOM Announcement No. 72 (2025)", url: "https://www.mofcom.gov.cn/zfxxgk/gkml/art/2025/art_43489ca6f2094b70954c25249702b4cc.html" } },
];

const snapshot = {
  schemaVersion: 1, edition, cutoff, window: { start: windowStart, end: cutoff },
  unit: "USD per pound", conversion: "USD per metric ton ÷ 2,204.62262",
  source: {
    publisher: "QuantFiPRO critical-metals pipeline",
    files: Object.fromEntries(Object.entries(files).map(([key, name]) => [key, { path: `scripts/data-pipeline/critical-metals/${name}`, sha256: sha256(raw[key]) }])),
  },
  methodology: {
    summary: "No continuous, single-product antimony spot-price series is available in the sources for 2023–2026. The chart therefore shows each indicator as what it is: annual averages as steps, published monthly assessments and dated price disclosures as separate marks, and a customs proxy as a subordinate line.",
    annual: `USGS Mineral Commodity Summaries annual average price, antimony metal minimum 99.65%, CIF; USGS cites Argus Media, Argus Non-Ferrous Markets. ${mcsAntimony.rows.some((row) => row.estimate) ? "The latest year is a USGS estimate." : ""} Earlier editions printed 2023 as $5.60e and 2024 as $9.50e; MCS 2026 revised them to $5.49 and $10.24.`.trim(),
    monthly: "Average monthly Argus prices for minimum 99.65% metal, CIF, as republished in USGS MCS 2025 and 2026. The two editions cite different months; they are discrete points, never joined.",
    rotterdam: "Dated Rotterdam or \"U.S. & Rotterdam\" metal prices cited in SEC and company documents. Point-in-time disclosures, not an assessment series.",
    proxy: `U.S. Census Bureau imports for consumption, HTS 8110.10.0000 (unwrought antimony and powders): monthly customs value divided by reported quantity. Customs value excludes duties, freight and insurance; it is not a spot price. Months under ${THIN_KG / 1000} tonnes are marked as thin. No 2023 months were retrieved, and months after the last retrieval are not shown.`,
    excludedSeries: "Not used: a spliced annual/monthly/proxy line, the presentation's annual bars (no named source), and uncited narrative figures.",
  },
  annual, discrete, customsProxy, excluded,
  trade: { importSourcesByForm, exportControls, monthlyUnwroughtImports: customsProxy.map(({ month, quantityKg, thin }) => ({ month, tonnes: Math.round(quantityKg / 100) / 10, thin })) },
};

const output = join(repo, "src/shared/data/financial-book/editions/2026", String(edition), "antimony-prices.json");
const text = `${JSON.stringify(snapshot, null, 1)}\n`;
if (args.check) {
  need((await readFile(output, "utf8")).replace(/\r\n/g, "\n") === text, "antimony-prices.json differs from the QuantFiPRO sources. Review and regenerate.");
  console.log(JSON.stringify({ checked: true, edition }));
} else {
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, text);
  console.log(JSON.stringify({ edition, annual: annual.length, discrete: discrete.length, customsProxy: customsProxy.length, excluded: excluded.length, firstProxy: customsProxy[0].month, lastProxy: customsProxy.at(-1).month }));
}
