import backfillUrl from "../../../data/uamyHistoricalBackfill.json?url";
import { validateHistoricalBackfill, type HistoricalBackfill } from "../../../../shared/utils/market/historical/series/historicalMarketCap";

const SYMBOL = "UAMY";
let pending: Promise<HistoricalBackfill> | undefined;

/**
 * The persisted Historical backfill (scripts/research/market/historical-caps),
 * bundled with the app and read once per launch, so the page never recomputes
 * or re-queries the history it holds.
 */
export function loadHistoricalBackfill(symbol: string): Promise<HistoricalBackfill | null> {
  if (symbol !== SYMBOL) return Promise.resolve(null);
  return pending ??= fetch(backfillUrl).then(async response => {
    if (!response.ok) throw new Error(`Bundled Historical backfill returned ${response.status}`);
    const backfill = validateHistoricalBackfill(await response.json(), SYMBOL);
    if (!backfill) throw new Error("Bundled Historical backfill is invalid");
    return backfill;
  }).catch(error => { pending = undefined; throw error; });
}
