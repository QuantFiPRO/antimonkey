import { queryInflux } from "../market/influxQuery";
import type { OptionPrint,QuoteSource,TradeSide,CaptureSource } from "./optionsTape";

/**
 * UAMY full-fidelity options tape — read layer over the `uamy_options` bucket.
 *
 * The dataset is produced by QuantFiPRO's options-retention pilot:
 *   - canonical record: append-only gzipped NDJSON spool (one file per session)
 *   - this bucket:      a query-optimised projection of that spool
 *
 * Two measurements:
 *   option_trade  one point per print, with the NBBO that was on the book AT
 *                 OR BEFORE that print, plus the measured age of that quote.
 *   option_quote  the full NBBO series, which is what makes spread history
 *                 possible (~166 quotes per trade for UAMY).
 *
 * Tags are only `underlying`, `contract`, `expiration`, `right` — everything
 * else is a field, which keeps series cardinality at ~273 for the whole pilot.
 *
 * ── Reading these numbers honestly ───────────────────────────────────────────
 * `quoteSource` and `quoteAgeMs` are not decoration. UAMY contracts quote
 * sparsely, so a print can legitimately be matched to a quote from minutes
 * earlier. Measured over the 10-session historical pilot: 99.7% of trades have
 * some quote context, but only 20% have one under a second old. Always read
 * `side` together with `quoteAgeMs`, and treat `side: "unknown"` as a real
 * answer — it means the book was one-sided, crossed, or too stale to call,
 * and no direction was invented to fill the gap.
 *
 * `captureSource` distinguishes `live_websocket` (millisecond timestamps, from
 * QFP's aggregator) from `rest_recovery` (nanosecond timestamps, backfilled
 * from historical REST). Snapshot context — iv, oi, delta and the other greeks
 * — exists only on live-captured prints; the historical REST path has no
 * per-trade greeks available, so those fields are absent, never zero.
 *
 * As the bucket actually stands, every print in it is `rest_recovery` and no
 * greek field exists in the schema at all, so those columns are universally
 * absent rather than sometimes-present. They are still queried and typed so the
 * app needs no change on the day live capture starts writing here.
 */

export const OPTIONS_BUCKET = "uamy_options";

export async function flux(query: string): Promise<Record<string, string>[]> {
  return parseAnnotatedCsv(await queryInflux(query));
}

/**
 * Parse Influx's CSV.
 *
 * Influx emits a fresh header row whenever the column set changes mid-response
 * (it does this between tables), so the header is tracked per block rather than
 * read once. Values are left as strings; callers coerce, because a blank cell
 * must become null rather than 0.
 */
function parseAnnotatedCsv(csv: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  let headers: string[] = [];
  for (const raw of csv.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { headers = []; continue; }
    if (line.startsWith("#")) continue;
    const cells = line.split(",");
    if (cells.includes("result") && cells.includes("table")) { headers = cells; continue; }
    if (headers.length === 0) continue;
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = cells[i] ?? ""; });
    out.push(row);
  }
  return out;
}

/** "" → null, so a missing field never reads as a measured zero. */
export const num = (v: string | undefined): number | null => {
  if (v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = <T extends string>(v: string | undefined): T | null =>
  v === undefined || v === "" ? null : (v as T);

const TRADE_FIELDS = [
  "price", "size", "premium", "exchange", "conditions",
  "bid", "ask", "bid_size", "ask_size", "mid", "spread", "spread_pct",
  "quote_age_ms", "quote_source", "side", "capture_source",
  "iv", "delta", "gamma", "oi", "spot", "strike",
];

function fieldFilter(fields: string[]): string {
  return fields.map((f) => `r._field == "${f}"`).join(" or ");
}

function toPrint(r: Record<string, string>): OptionPrint {
  return {
    time: r._time ?? "",
    contract: r.contract ?? "",
    expiration: r.expiration ?? "",
    right: (r.right as "call" | "put") ?? "call",
    strike: num(r.strike) ?? 0,
    price: num(r.price) ?? 0,
    size: num(r.size) ?? 0,
    premium: num(r.premium) ?? 0,
    exchange: num(r.exchange),
    conditions: str(r.conditions),
    bid: num(r.bid),
    ask: num(r.ask),
    bidSize: num(r.bid_size),
    askSize: num(r.ask_size),
    mid: num(r.mid),
    spread: num(r.spread),
    spreadPct: num(r.spread_pct),
    quoteAgeMs: num(r.quote_age_ms),
    quoteSource: str<QuoteSource>(r.quote_source),
    side: str<TradeSide>(r.side),
    captureSource: str<CaptureSource>(r.capture_source),
    iv: num(r.iv),
    delta: num(r.delta),
    gamma: num(r.gamma),
    openInterest: num(r.oi),
    spot: num(r.spot),
  };
}


/**
 * Newest first.
 *
 * Influx sorts within each table, and `pivot` can leave more than one, so the
 * ordering that comes back is only reliable once the stream has been flattened
 * with `group()`. The client-side pass is the belt to that braces — and it also
 * settles ties that `Date` cannot, since the stored timestamps are nanosecond
 * precision and consecutive legs of one sweep routinely share a millisecond.
 */
function byTimeDesc(a: OptionPrint, b: OptionPrint): number {
  const delta = Date.parse(b.time) - Date.parse(a.time);
  if (Number.isFinite(delta) && delta !== 0) return delta;
  return a.time < b.time ? 1 : a.time > b.time ? -1 : 0;
}

/** Every captured print for one ET session, newest first. */
export async function fetchSessionPrints(date: string, limit = 2000): Promise<OptionPrint[]> {
  const rows = await flux(`from(bucket: "${OPTIONS_BUCKET}")
  |> range(start: ${date}T00:00:00Z, stop: ${date}T23:59:59Z)
  |> filter(fn: (r) => r._measurement == "option_trade")
  |> filter(fn: (r) => ${fieldFilter(TRADE_FIELDS)})
  |> pivot(rowKey: ["_time", "contract"], columnKey: ["_field"], valueColumn: "_value")
  |> group()
  |> sort(columns: ["_time"], desc: true)
  |> limit(n: ${limit})`);
  return rows.map(toPrint).sort(byTimeDesc);
}

/**
 * Prints at or after a timestamp, newest first — the polling read.
 *
 * Influx treats `range(start:)` as inclusive and the stored timestamps carry
 * nanosecond precision that a JS Date cannot represent, so the boundary print
 * comes back again on every poll. Callers de-duplicate on `printKey` rather
 * than trying to nudge the range by a nanosecond.
 */
export async function fetchPrintsSince(afterIso: string, limit = 2000): Promise<OptionPrint[]> {
  const rows = await flux(`from(bucket: "${OPTIONS_BUCKET}")
  |> range(start: ${afterIso})
  |> filter(fn: (r) => r._measurement == "option_trade")
  |> filter(fn: (r) => ${fieldFilter(TRADE_FIELDS)})
  |> pivot(rowKey: ["_time", "contract"], columnKey: ["_field"], valueColumn: "_value")
  |> group()
  |> sort(columns: ["_time"], desc: true)
  |> limit(n: ${limit})`);
  return rows.map(toPrint).sort(byTimeDesc);
}

/**
 * The fields the directional classification reads, plus `size` for block
 * detection — nothing else is fetched.
 */
const FLOW_FIELDS = ["premium", "size", "bid", "ask", "quote_age_ms", "quote_source", "side"];

/**
 * The whole retained tape in one read, for session-level history.
 *
 * Only what `summarizeFlow` needs travels, so a fortnight of prints stays well
 * under a megabyte. Newest first under a row limit: `truncated` reports that
 * the limit was hit, because the oldest session in the result may then be cut
 * part-way through — callers must drop it rather than report it short.
 */
export async function fetchFlowHistoryPrints(
  days = 400,
  limit = 50_000,
): Promise<{ prints: OptionPrint[]; truncated: boolean }> {
  const rows = await flux(`from(bucket: "${OPTIONS_BUCKET}")
  |> range(start: -${days}d)
  |> filter(fn: (r) => r._measurement == "option_trade")
  |> filter(fn: (r) => ${fieldFilter(FLOW_FIELDS)})
  |> pivot(rowKey: ["_time", "contract"], columnKey: ["_field"], valueColumn: "_value")
  |> keep(columns: ["_time", "contract", "right", "expiration", ${FLOW_FIELDS.map((f) => `"${f}"`).join(", ")}])
  |> group()
  |> sort(columns: ["_time"], desc: true)
  |> limit(n: ${limit})`);
  return { prints: rows.map(toPrint), truncated: rows.length >= limit };
}
