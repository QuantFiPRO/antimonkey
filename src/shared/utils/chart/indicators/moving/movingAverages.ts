/**
 * Moving averages for the dashboard price chart.
 *
 * Every average here is computed over a series that reaches back BEFORE the
 * visible range — lookback bars at the chart's own interval, padded with daily
 * closes where the interval's history runs out — and is then emitted only from
 * the first visible bar on. That is what makes each line start at the chart's
 * left edge instead of `window` bars in. Only where the symbol's history itself
 * begins inside the window does an average run over the bars that exist.
 */

export interface SeriesPoint {
  x: number;
  y: number;
}

/**
 * Bars before the visible range for a moving average to warm up on. EMA-200
 * needs roughly three windows before its seed stops showing, so 600.
 */
export const MA_WARMUP_BARS = 600;

const ET_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The ET session date at an instant, as a YYYY-MM-DD key. */
export function etSessionKey(ms: number): string {
  return ET_DAY.format(new Date(ms));
}

/** Median number of bars per ET session — 78 for 5-minute bars, 1 for daily, <1 for weekly. */
export function barsPerSession(bars: SeriesPoint[]): number {
  if (bars.length === 0) return 1;
  const counts = new Map<string, number>();
  for (const bar of bars) {
    const key = etSessionKey(bar.x);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const sorted = [...counts.values()].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  // Weekly bars land on distinct dates too; tell them apart by spacing.
  if (median === 1 && bars.length >= 2) {
    const span = bars[bars.length - 1].x - bars[0].x;
    const daysPerBar = span / 86_400_000 / (bars.length - 1);
    if (daysPerBar > 3) return 1 / Math.round(daysPerBar / 1.4);
  }
  return median;
}

/**
 * The visible bars, extended backwards for a moving average.
 *
 * `lookback` is history at the chart's own interval (only the part before the
 * first visible bar is used). When it is shorter than `need` — Yahoo stops
 * serving hourly bars after 730 days, so a 2Y chart has none — the gap is
 * filled from `dailyCloses`, each close repeated once per bar a session holds.
 * That approximates an intraday bar by its session's close, which moves a
 * 200-bar average far less than starting the line 200 bars late would hide.
 * Coarser-than-daily charts are never padded from daily closes.
 */
export function extendForMovingAverage(
  visible: SeriesPoint[],
  lookback: SeriesPoint[],
  dailyCloses: SeriesPoint[],
  need = MA_WARMUP_BARS,
): SeriesPoint[] {
  if (visible.length === 0) return [];
  const first = visible[0].x;
  const prior = lookback.filter((point) => point.x < first).sort((a, b) => a.x - b.x);
  const perSession = barsPerSession(visible);

  let padding: SeriesPoint[] = [];
  if (prior.length < need && perSession >= 1) {
    const before = prior.length > 0 ? prior[0].x : first;
    const beforeKey = etSessionKey(before);
    const repeat = Math.max(1, Math.round(perSession));
    const closes = dailyCloses
      .filter((point) => point.x < before && etSessionKey(point.x) < beforeKey)
      .sort((a, b) => a.x - b.x);
    const sessionsNeeded = Math.ceil((need - prior.length) / repeat);
    for (const close of closes.slice(-sessionsNeeded)) {
      for (let i = 0; i < repeat; i++) padding.push(close);
    }
    padding = padding.slice(-(need - prior.length));
  }

  return [...padding, ...prior, ...visible];
}

/**
 * Simple moving average over `series`, emitted for points at or after `fromX`.
 * Until the series holds `window` bars the average runs over what it has.
 */
export function simpleMovingAverage(series: SeriesPoint[], window: number, fromX: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  let sum = 0;
  for (let i = 0; i < series.length; i++) {
    sum += series[i].y;
    if (i >= window) sum -= series[i - window].y;
    if (series[i].x >= fromX) out.push({ x: series[i].x, y: sum / Math.min(i + 1, window) });
  }
  return out;
}

/**
 * Exponential moving average (k = 2 / (window + 1)) over `series`, emitted for
 * points at or after `fromX`. Seeded the standard way — the simple average of
 * the first `window` bars — and, where history is shorter than that, carried by
 * the running mean until the seed exists.
 */
export function exponentialMovingAverage(series: SeriesPoint[], window: number, fromX: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  const k = 2 / (window + 1);
  let sum = 0;
  let ema = 0;
  for (let i = 0; i < series.length; i++) {
    const value = series[i].y;
    if (i < window) {
      sum += value;
      ema = sum / (i + 1);
    } else {
      ema = value * k + ema * (1 - k);
    }
    if (series[i].x >= fromX) out.push({ x: series[i].x, y: ema });
  }
  return out;
}

/**
 * A daily moving average read at every visible bar, whatever the bar interval.
 *
 * At each bar it is the mean of the `window − 1` daily closes of the sessions
 * before that bar's own session, plus the bar's price — the value the DMA will
 * print if the session closes where that bar is. On a daily chart that is
 * exactly the textbook DMA; on an intraday chart it is the live DMA, which is
 * why the line spans the whole range instead of stepping once per day and
 * starting at the second session. Before a symbol has `window − 1` prior
 * closes, it averages over the closes it has.
 */
export function dailyMovingAverageAt(
  bars: SeriesPoint[],
  dailyCloses: SeriesPoint[],
  window: number,
): SeriesPoint[] {
  const closes = [...dailyCloses]
    .map((point) => ({ key: etSessionKey(point.x), y: point.y }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  // One close per session: a duplicate date keeps the later row.
  const keys: string[] = [];
  const values: number[] = [];
  for (const close of closes) {
    if (keys.length > 0 && keys[keys.length - 1] === close.key) values[values.length - 1] = close.y;
    else {
      keys.push(close.key);
      values.push(close.y);
    }
  }
  const prefix = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) prefix[i + 1] = prefix[i] + values[i];

  const sessionsBefore = (key: string) => {
    let lo = 0;
    let hi = keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keys[mid] < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const out: SeriesPoint[] = [];
  let lastKey = "";
  let priorEnd = 0;
  for (const bar of bars) {
    const key = etSessionKey(bar.x);
    if (key !== lastKey) {
      priorEnd = sessionsBefore(key);
      lastKey = key;
    }
    const start = Math.max(0, priorEnd - (window - 1));
    const count = priorEnd - start;
    out.push({ x: bar.x, y: (prefix[priorEnd] - prefix[start] + bar.y) / (count + 1) });
  }
  return out;
}
