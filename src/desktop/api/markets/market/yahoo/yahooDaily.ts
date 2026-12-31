import { fetchYahooBars, type YahooOHLCVPoint } from "./yahoo";

const DAY_MS = 86_400_000;

/** Yahoo ranges from shortest to longest, each with the largest gap (in days)
 * it still closes with a margin for weekends and holidays. */
const DAILY_RANGES: ReadonlyArray<readonly [range: string, maxGapDays: number]> = [
  ["5d", 4], ["1mo", 25], ["3mo", 85], ["6mo", 175], ["1y", 355],
  ["2y", 720], ["5y", 1815], ["10y", 3640],
];

/**
 * The smallest Yahoo range that reaches back past the newest daily bar we
 * already hold. The bundled seed carries the full history, so a normal refresh
 * asks only for the last few sessions; a long-closed app catches up in one call.
 */
export function yahooDailyRange(lastBarTime: number | undefined, now: number): string {
  if (lastBarTime === undefined || !Number.isFinite(lastBarTime)) return "max";
  const gapDays = Math.max(0, (now - lastBarTime) / DAY_MS);
  return DAILY_RANGES.find(([, maxGapDays]) => gapDays <= maxGapDays)?.[0] ?? "max";
}

/** Keyless daily OHLCV from Yahoo, only as far back as `lastBarTime` requires. */
export function fetchYahooDailyTier(
  symbol: string,
  lastBarTime?: number,
  now = Date.now(),
): Promise<YahooOHLCVPoint[]> {
  const range = yahooDailyRange(lastBarTime, now);
  return fetchYahooBars(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}&includePrePost=false`,
  );
}
