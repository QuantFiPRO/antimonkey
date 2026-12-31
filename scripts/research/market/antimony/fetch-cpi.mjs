/**
 * U.S. CPI-U (all items, U.S. city average, not seasonally adjusted, series
 * CUUR0000SA0, 1982-84 = 100), monthly from January 1913, from the BLS public
 * API (version 1 needs no key and serves ten years per request). Annual
 * values before 1913 come from the Minneapolis Fed historical table (Albert
 * Rees cost-of-living index, 1967 = 100), rescaled to the BLS base at 1913.
 * The Antimony page uses it to restate prices in today's dollars.
 *
 *   node scripts/research/market/antimony/fetch-cpi.mjs
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SERIES = "CUUR0000SA0";
const API = `https://api.bls.gov/publicAPI/v1/timeseries/data/${SERIES}`;
// Minneapolis Fed, "Consumer Price Index, 1800-", Annual Average Index (1967 = 100), as printed; 1913 is the splice year.
const MINNEAPOLIS_1967 = { 1900: 25, 1901: 25, 1902: 26, 1903: 27, 1904: 27, 1905: 27, 1906: 27, 1907: 28, 1908: 27, 1909: 27, 1910: 28, 1911: 28, 1912: 29, 1913: 29.7 };

const monthly = {};
const unpublished = [];
const lastYear = new Date().getUTCFullYear();
for (let start = 1913; start <= lastYear; start += 10) {
  const end = Math.min(start + 9, lastYear);
  // The year range is honoured only in a POST body; a GET returns the latest three years.
  const response = await fetch(API.replace(`/${SERIES}`, ""), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ seriesid: [SERIES], startyear: String(start), endyear: String(end) }),
  });
  const body = await response.json();
  if (body.status !== "REQUEST_SUCCEEDED") throw new Error(`${start}-${end}: ${body.status} ${JSON.stringify(body.message)}`);
  for (const row of body.Results.series[0].data) {
    if (!/^M(0[1-9]|1[0-2])$/.test(row.period)) continue;
    const value = Number(row.value);
    if (Number.isFinite(value)) monthly[`${row.year}-${row.period.slice(1)}`] = value;
    else unpublished.push({ month: `${row.year}-${row.period.slice(1)}`, note: row.footnotes?.map((note) => note.text).filter(Boolean).join("; ") ?? "" });
  }
  process.stdout.write(`${start}-${end} `);
}

// A month BLS never published (October 2025, the 2025 lapse in appropriations)
// takes the mean of the months either side, and is listed as an estimate.
const estimated = {};
for (const { month } of unpublished) {
  const [year, number] = month.split("-").map(Number);
  const before = `${number === 1 ? year - 1 : year}-${String(number === 1 ? 12 : number - 1).padStart(2, "0")}`;
  const after = `${number === 12 ? year + 1 : year}-${String(number === 12 ? 1 : number + 1).padStart(2, "0")}`;
  if (monthly[before] && monthly[after]) estimated[month] = Math.round((monthly[before] + monthly[after]) / 2 * 1000) / 1000;
}
Object.assign(monthly, estimated);
const months = Object.keys(monthly).sort();
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const bls1913 = mean(months.filter((month) => month.startsWith("1913-")).map((month) => monthly[month]));
const factor = bls1913 / MINNEAPOLIS_1967[1913];
const annualBefore1913 = Object.fromEntries(Object.entries(MINNEAPOLIS_1967).filter(([year]) => Number(year) < 1913)
  .map(([year, value]) => [year, Math.round(value * factor * 1000) / 1000]));

writeFileSync(join(here, "evidence", "cpi-u.json"), `${JSON.stringify({
  series: SERIES,
  description: "CPI-U, all items, U.S. city average, not seasonally adjusted, 1982-84 = 100",
  source: "https://www.bls.gov/cpi/",
  before1913: {
    source: "https://www.minneapolisfed.org/about-us/monetary-policy/inflation-calculator/consumer-price-index-1800-",
    note: "Annual Average Index (1967 = 100; 1890-1912 from Albert Rees's cost-of-living index; the page calls pre-1913 values estimates), rescaled so 1913 equals the BLS 1913 average",
    rescale: Math.round(factor * 1e6) / 1e6,
  },
  latestMonth: months.at(-1),
  unpublished,
  estimated,
  annualBefore1913,
  monthly: Object.fromEntries(months.map((month) => [month, monthly[month]])),
}, null, 1)}\n`);
console.log(`\n${months.length} months, ${months[0]} → ${months.at(-1)}; 1913 rescale ${factor.toFixed(4)}`);
