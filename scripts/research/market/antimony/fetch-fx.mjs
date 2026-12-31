/**
 * Chinese yuan per U.S. dollar from the Federal Reserve H.10 release via FRED:
 * monthly averages (EXCHUS, from 1981) and daily noon buying rates (DEXCHUS).
 * The Antimony page converts Chinese domestic prices to USD with the rate of
 * the price's own day, month or period.
 *
 *   node scripts/research/market/antimony/fetch-fx.mjs
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

async function series(id) {
  const response = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`);
  if (!response.ok) throw new Error(`${id}: HTTP ${response.status}`);
  const [, ...lines] = (await response.text()).trim().split(/\r?\n/);
  const out = {};
  for (const line of lines) {
    const [date, value] = line.split(",");
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) out[date] = number;
  }
  return out;
}

const monthly = Object.fromEntries(Object.entries(await series("EXCHUS")).map(([date, value]) => [date.slice(0, 7), value]));
const daily = await series("DEXCHUS");
writeFileSync(join(here, "evidence", "fx-cny-usd.json"), `${JSON.stringify({
  unit: "CNY per USD",
  source: "Board of Governors of the Federal Reserve System, H.10, via FRED (EXCHUS monthly average, DEXCHUS daily noon buying rate)",
  sourceUrl: "https://fred.stlouisfed.org/series/EXCHUS",
  monthly,
  daily,
}, null, 0).replace(/,"/g, ',\n"')}\n`);
console.log(`${Object.keys(monthly).length} months, ${Object.keys(daily).length} days`);
