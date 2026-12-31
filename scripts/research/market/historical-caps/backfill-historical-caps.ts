/**
 * Historical backfill: share-count history, estimated market cap for every
 * stored session, and recovered intraday ranges, persisted for the desktop app.
 *
 *   node scripts/research/market/historical-caps/backfill-historical-caps.ts
 *     [--through YYYY-MM-DD] [--refresh-sec] [--bars influx.csv] [--splits splits.json] [--check]
 *
 * Deterministic and idempotent: the outputs depend only on the evidence files,
 * the stored bars and the split events, carry no run timestamp, and are
 * rewritten only when their content changes. --check exits 1 instead of writing.
 * Sessions after the backfill are extended by the page itself with the same
 * functions; rerun this after each new 10-Q/10-K (with --refresh-sec) or at
 * will to fold new sessions in.
 */
import { createHash } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { applySplitAdjustments, detectSuspectSplits, toSessionDate, type SplitEvent } from "../../../../src/shared/utils/market/historical/series/historicalSeries.ts";
import { resolveMarketCaps, type OhlcRepair, type PersistedCapRow, type RangeNote } from "../../../../src/shared/utils/market/historical/series/historicalMarketCap.ts";
import { buildShareObservations, fetchXbrlCapture, type FilingCounts, type XbrlCapture } from "./shareEvidence.ts";
import { barsFromInfluxCsv, fetchInfluxCsv, fetchYahooSplits } from "./marketSources.ts";

const SYMBOL = "UAMY";
const CIK = 101538;
const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const at = (path: string) => `${repo}${path}`;
const EVIDENCE = "scripts/research/market/historical-caps/evidence/";
const OUT_SHARES = "src/desktop/data/uamySharesHistory.json";
const OUT_BACKFILL = "src/desktop/data/uamyHistoricalBackfill.json";

const args = process.argv.slice(2);
const flags = new Set(["--refresh-sec", "--check"]);
const valued = new Set(["--through", "--bars", "--splits"]);
for (let index = 0; index < args.length; index++) {
  if (valued.has(args[index]) && args[index + 1] && !args[index + 1].startsWith("--")) index++;
  else if (!flags.has(args[index])) throw new Error(`Unknown or incomplete argument: ${args[index]}`);
}
const option = (name: string) => { const index = args.indexOf(name); return index < 0 ? undefined : args[index + 1]; };
const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(at(path), "utf8")) as T;
const sha256 = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

const filingCounts = await readJson<FilingCounts>(`${EVIDENCE}uamy-filing-share-counts.json`);
const xbrlPath = `${EVIDENCE}uamy-sec-xbrl-shares.json`;
const xbrl = args.includes("--refresh-sec")
  ? await fetchXbrlCapture(CIK, SYMBOL, process.env.SEC_USER_AGENT || "Antimonkey-research-script/0.1", toSessionDate(new Date().toISOString()))
  : await readJson<XbrlCapture>(xbrlPath);
const backendDifferences = await readJson<unknown[]>(`${EVIDENCE}backend-share-differences.json`);
const fmp = await readJson<{ source: string; bars: [string, number, number, number, number, number][] }>(`${EVIDENCE}uamy-fmp-flat-sessions.json`);
type TradeCheck = { date: string; cnbcFt: number[] | string; finra?: { facility: string; totalVolume: number } | string };
const tradeChecks = await readJson<{ sessions: TradeCheck[] }>(`${EVIDENCE}uamy-no-trade-verification.json`);
const { observations, rejected } = buildShareObservations(filingCounts, xbrl);

const csvPath = option("--bars");
const allBars = barsFromInfluxCsv(csvPath ? await readFile(csvPath, "utf8") : await fetchInfluxCsv(SYMBOL, at(".env")));
const splitsPath = option("--splits");
const splits: SplitEvent[] = splitsPath ? JSON.parse(await readFile(splitsPath, "utf8")) : await fetchYahooSplits(SYMBOL);

// A session is complete once its date has passed, or after 18:00 ET on the day.
const now = new Date();
const today = toSessionDate(now.toISOString());
const etHour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(now));
const through = option("--through") ?? allBars.map(bar => bar.date).filter(date => date < today || (date === today && etHour >= 18)).at(-1);
if (!through) throw new Error("No completed session to backfill");
const bars = allBars.filter(bar => bar.date <= through);

const suspects = detectSuspectSplits(applySplitAdjustments(bars, splits));
if (suspects.size > 0) throw new Error(`Possible unreported splits on ${[...suspects].join(", ")}; confirm the share basis before persisting`);
const caps = resolveMarketCaps(bars, { observations, splits });
const rows: PersistedCapRow[] = bars.map((bar, index) => {
  const cap = caps[index];
  if (cap.marketCap === null || cap.shares === null || cap.sharesDate === null || (index > 0 && cap.marketCapChange === null)) {
    throw new Error(`${bar.date} has no share count in force; extend the evidence before persisting`);
  }
  return [bar.date, bar.close, cap.shares, cap.sharesDate, cap.marketCap, cap.marketCapChange];
});

// Flat stored sessions: recover a range collapsed by cent rounding, or confirm it.
// Zero-volume sessions are checked against a feed outside the Yahoo/FMP lineage and FINRA.
const fmpBars = new Map(fmp.bars.map(row => [row[0], row]));
const checks = new Map(tradeChecks.sessions.map(row => [row.date, row]));
const ohlcRepairs: OhlcRepair[] = [];
const rangeNotes: RangeNote[] = [];
const noTrade: string[] = [];
const unverified: string[] = [];
const unverifiedNoTrade: string[] = [];
let singlePrice = 0;
for (const bar of bars.filter(row => row.high === row.low)) {
  if (bar.volume === 0) {
    const check = checks.get(bar.date);
    if (!check) unverifiedNoTrade.push(bar.date);
    else if (Array.isArray(check.cnbcFt) && check.cnbcFt[4] > 0) {
      const [, high, low, close, volume] = check.cnbcFt;
      ohlcRepairs.push({ date: bar.date, high, low, close, volume });
    } else if (typeof check.finra === "object") {
      const { totalVolume, facility } = check.finra;
      const oddLot = totalVolume < 100 ? " Odd-lot trades do not set a session high or low." : "";
      rangeNotes.push({ date: bar.date, note: `FINRA reports ${totalVolume} shares traded (${facility}), but no price source has a bar for this session, so its high and low cannot be sourced.${oddLot}` });
    } else noTrade.push(bar.date);
    continue;
  }
  const source = fmpBars.get(bar.date);
  if (!source || Math.abs(source[4] - bar.close) > 0.005 + 1e-9) unverified.push(bar.date);
  else if (source[2] > source[3]) ohlcRepairs.push({ date: bar.date, high: source[2], low: source[3], close: source[4] });
  else singlePrice++;
}

const sharesFile = {
  symbol: SYMBOL,
  schemaVersion: 2,
  source: "SEC EDGAR. From 2011: XBRL us-gaap:CommonStockSharesOutstanding less us-gaap:TreasuryStockCommonShares at each balance-sheet date, and dei:EntityCommonStockSharesOutstanding cover counts. Before 2011: the same two figures read from each 10-KSB/10-QSB/10-K/10-Q text (evidence in scripts/research/market/historical-caps/evidence).",
  basis: "Each observation is a count of common shares outstanding, net of treasury stock, at its own date: a balance sheet at period end, or a filing cover page as of the date it states. Carried forward until the next observation. No UAMY split has been effected.",
  xbrlCapturedAt: xbrl.capturedAt,
  observations,
  rejected,
  backendDifferences,
};
const backfillFile = {
  symbol: SYMBOL,
  schemaVersion: 1,
  method: "Estimated market cap = raw session close from uamy_stock/stock_price (the series Historical displays) x common shares in force from uamySharesHistory.json (latest observation on or before the session, split-adjusted), rounded to whole dollars. marketCapChange = this session's cap less the previous session's.",
  through,
  inputs: { sessions: bars.length, firstSession: bars[0].date, barsSha256: sha256(bars), sharesSha256: sha256(observations), splits },
  columns: ["date", "close", "shares", "sharesDate", "marketCap", "marketCapChange"],
  caps: rows,
  ohlcRepairs,
  rangeNotes,
  rangeAudit: {
    rule: "A traded stored bar with high equal to low is checked against FMP's four-decimal bar: a range lost to cent rounding is restored, a single-price session keeps its 0% range. A zero-volume bar is checked against the CNBC/FT feed (outside the Yahoo/FMP lineage) and FINRA trade reports: a sourced trade restores that session's high, low and volume; FINRA-reported trades with no bar keep the range unavailable with a note; with neither, the session had no trades and has no high or low.",
    ohlcSource: fmp.source,
    tradeCheckSource: `${EVIDENCE}uamy-no-trade-verification.json`,
    roundingRepairs: ohlcRepairs.filter(repair => repair.volume === undefined).length,
    tradedSessionsRestored: ohlcRepairs.filter(repair => repair.volume !== undefined).map(repair => repair.date),
    tradedWithoutRange: rangeNotes.map(note => note.date),
    singlePriceSessions: singlePrice,
    noTradeSessions: noTrade,
    unverifiedFlatSessions: unverified,
    unverifiedNoTradeSessions: unverifiedNoTrade,
  },
};

/** Stable JSON that keeps each flat record (a row, an observation) on one line. */
function serialize(value: object): string {
  const inline: string[] = [];
  const flat = (inner: unknown) => inner !== null && typeof inner === "object"
    && Object.values(inner).every(item => item === null || typeof item !== "object");
  const text = JSON.stringify(value, (key, inner) => (key !== "" && flat(inner) ? `@@${inline.push(JSON.stringify(inner)) - 1}@@` : inner), 2);
  return `${text.replace(/"@@(\d+)@@"/g, (_, index: string) => inline[Number(index)])}\n`;
}

const outputs: [string, string][] = [[OUT_SHARES, serialize(sharesFile)], [OUT_BACKFILL, serialize(backfillFile)]];
if (args.includes("--refresh-sec")) outputs.unshift([xbrlPath, serialize(xbrl)]);
let changed = 0;
for (const [path, text] of outputs) {
  // Checkouts with core.autocrlf hold CRLF copies; only content counts as a change.
  const current = (await readFile(at(path), "utf8").catch(() => "")).replace(/\r\n/g, "\n");
  if (current === text) continue;
  changed++;
  if (args.includes("--check")) { console.error(`out of date: ${path}`); continue; }
  await writeFile(at(`${path}.tmp`), text);
  await rename(at(`${path}.tmp`), at(path));
  console.log(`wrote ${path}`);
}
console.log(JSON.stringify({
  through, sessions: rows.length, shareObservations: observations.length, rejectedObservations: rejected.length,
  ohlcRepairs: ohlcRepairs.length, tradedWithoutRange: rangeNotes.length, singlePrice, noTrade: noTrade.length,
  unverified: unverified.length + unverifiedNoTrade.length, changedFiles: changed,
}));
if (args.includes("--check") && changed > 0) process.exitCode = 1;
