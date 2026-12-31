/**
 * Copy the annual antimony rows out of QuantFiPRO's critical-metals pipeline
 * into this repo's evidence folder, so the Antimony page builds without the
 * QFP checkout. Values are copied, never re-derived.
 *
 *   node scripts/research/market/antimony/import-qfp-annual.mjs [--qfp-repo ../infortheory]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({ options: { "qfp-repo": { type: "string", default: resolve(here, "../../../../../infortheory") } } });
const dir = join(args["qfp-repo"], "scripts/data-pipeline/critical-metals");
const read = (name) => JSON.parse(readFileSync(join(dir, name), "utf8"));
const write = (name, value) => writeFileSync(join(here, "evidence", name), `${JSON.stringify(value, null, 1)}\n`);
const LB_PER_T = 2204.62262;

const ds140 = read("usgs-ds140-seed.json");
const deep = ds140.metals.find((metal) => metal.metal === "antimony");
write("usgs-ds140-antimony.json", {
  title: ds140.source, landingUrl: deep.landingUrl, assetUrl: deep.assetUrl, retrieved: ds140.retrievedAt,
  measure: deep.note, rows: deep.rows.map((row) => ({ year: row.year, usdPerT: row.nominal_usd_per_t })),
});

const mcs = read("mcs-recent-seed.json");
const recent = mcs.metals.find((metal) => metal.metal === "antimony");
write("usgs-mcs-antimony.json", {
  product: recent.mcs_detail, basis: "Cost, insurance and freight; USGS cites Argus Media, Argus Non-Ferrous Markets",
  rows: [
    // MCS 2026 does not reach back to 2020; its last edition to print 2020 is MCS 2025.
    { year: 2020, usdPerLb: 2.67, estimate: false, edition: "Mineral Commodity Summaries 2025", sourceUrl: "https://pubs.usgs.gov/periodicals/mcs2025/mcs2025-antimony.pdf" },
    ...recent.rows.map((row) => ({ year: row.year, usdPerLb: row.native, estimate: row.estimate, edition: "Mineral Commodity Summaries 2026", sourceUrl: mcs.sourceUrl })),
  ].map((row) => ({ ...row, usdPerT: Math.round(row.usdPerLb * LB_PER_T * 100) / 100 })),
});
console.log(`DS-140 ${deep.rows.length} years, MCS ${recent.rows.length + 1} years`);
