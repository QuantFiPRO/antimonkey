#!/usr/bin/env node
/**
 * Backfill FINRA short volume data for UAMY into a CSV.
 * Output: scripts/research/market/short_interest_uamy.csv
 *
 * Usage:
 *   node scripts/research/market/backfill-short-volume.mjs [--days 365] [--symbol UAMY]
 *
 * FINRA publishes daily RegSHO files at:
 *   https://cdn.finra.org/equity/regsho/daily/CNMSshvol{YYYYMMDD}.txt
 * Files only exist for trading days (no weekends/holidays).
 */

import { writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Parse CLI args
const args = process.argv.slice(2);
function getArg(name, defaultVal) {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : defaultVal;
}

const SYMBOL = getArg("--symbol", "UAMY").toUpperCase();
const DAYS_BACK = parseInt(getArg("--days", "365"), 10);
const OUT_FILE = join(__dirname, `short_interest_${SYMBOL.toLowerCase()}.csv`);

// Rate limit: small delay between requests to be polite
const DELAY_MS = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Format date as YYYYMMDD
function fmtDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
}

// Format date as ISO for InfluxDB
function toISO(dateStr) {
  // dateStr = "YYYYMMDD"
  const y = dateStr.slice(0, 4);
  const m = dateStr.slice(4, 6);
  const d = dateStr.slice(6, 8);
  return `${y}-${m}-${d}T00:00:00Z`;
}

// Skip weekends
function isWeekday(d) {
  const day = d.getDay();
  return day !== 0 && day !== 6;
}

async function fetchDay(dateStr) {
  const url = `https://cdn.finra.org/equity/regsho/daily/CNMSshvol${dateStr}.txt`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (antimonkey-backfill)" },
    });
    if (res.status !== 200) return null;

    const text = await res.text();
    for (const line of text.split("\n")) {
      const parts = line.split("|");
      if (parts[1]?.toUpperCase() === SYMBOL) {
        const shortVol = parseInt(parts[2]) || 0;
        const shortExempt = parseInt(parts[3]) || 0;
        const totalVol = parseInt(parts[4]) || 0;
        const ratio = totalVol > 0 ? (shortVol / totalVol) : 0;
        return { shortVol, shortExempt, totalVol, ratio };
      }
    }
    return null; // file exists but symbol not found
  } catch {
    return null;
  }
}

async function main() {
  console.log(`Backfilling ${DAYS_BACK} days of FINRA short volume for ${SYMBOL}...`);
  console.log(`Output: ${OUT_FILE}\n`);

  const rows = [];
  let fetched = 0;
  let found = 0;
  let skipped = 0;

  for (let i = DAYS_BACK; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);

    if (!isWeekday(d)) {
      skipped++;
      continue;
    }

    const dateStr = fmtDate(d);
    fetched++;

    const data = await fetchDay(dateStr);
    if (data) {
      found++;
      rows.push({
        time: toISO(dateStr),
        symbol: SYMBOL,
        short_volume: data.shortVol,
        short_exempt_volume: data.shortExempt,
        total_volume: data.totalVol,
        short_volume_ratio: data.ratio.toFixed(4),
      });

      // Progress every 20 rows
      if (found % 20 === 0) {
        process.stdout.write(`  Found ${found} rows (${fetched} days checked)...\r`);
      }
    }

    await sleep(DELAY_MS);
  }

  console.log(`\nDone! ${found} data points from ${fetched} trading days (${skipped} weekend days skipped)`);

  if (rows.length === 0) {
    console.log("No data found.");
    return;
  }

  // Write CSV
  const header = "_time,symbol,short_volume,short_exempt_volume,total_volume,short_volume_ratio";
  const csvLines = rows.map(
    (r) => `${r.time},${r.symbol},${r.short_volume},${r.short_exempt_volume},${r.total_volume},${r.short_volume_ratio}`
  );
  const csv = [header, ...csvLines].join("\n") + "\n";

  writeFileSync(OUT_FILE, csv, "utf-8");
  console.log(`Wrote ${rows.length} rows to ${OUT_FILE}`);
  console.log(`\nCSV columns:`);
  console.log(`  _time              - ISO 8601 timestamp (for InfluxDB)`);
  console.log(`  symbol             - Tag: UAMY`);
  console.log(`  short_volume       - Field: off-exchange short volume`);
  console.log(`  short_exempt_volume - Field: short exempt volume`);
  console.log(`  total_volume       - Field: total off-exchange volume`);
  console.log(`  short_volume_ratio - Field: short_volume / total_volume`);
}

main().catch(console.error);
