import type { ChartBar } from "../../series/chartSeriesTiers";
import type { SetupActivity, SetupCompression, SetupLevel, SetupSide } from "./studyTypes";
import { sniperMetrics, type SniperMetric } from "./sniperMetrics";
import { sma } from "./studyMath";

/** Bars a squeeze must last before it is drawn or its release is marked. */
const MIN_COMPRESSION = 5;

/** Observed participation/structure events complement the scored model; they are not extra buy/sell predictions. */
export function sniperActivity(bars: readonly ChartBar[], metrics: readonly SniperMetric[] = sniperMetrics(bars)) {
  const activity: SetupActivity[] = [], compressions: SetupCompression[] = [], levels: SetupLevel[] = [];
  const volume = sma(bars.map(bar => bar.volume), 20), active = new Map<SetupLevel, number>();
  // V8: one mark per bar, per-kind spacing, and trend-aligned breakouts only.
  const last: Record<SetupActivity["kind"], number> = { volume: -Infinity, breakout: -Infinity, release: -Infinity, rejection: -Infinity };
  const spacing: Record<SetupActivity["kind"], number> = { volume: 10, breakout: 12, release: 6, rejection: 12 };
  let count = 0, compression: SetupCompression | undefined;
  for (let i = 20; i < bars.length; i++) {
    const bar = bars[i], m = metrics[i], relative = volume[i - 1] > 0 ? bar.volume / volume[i - 1] : 0;
    for (const [level, started] of active) {
      level.end = bar.time;
      if (i - started >= 24
        || (level.side === "bull" ? bar.close < level.price - m.atr * .25 : bar.close > level.price + m.atr * .25)) active.delete(level);
    }
    const priorCount = count;
    count = m.squeeze ? count + 1 : 0;
    if (count === MIN_COMPRESSION) {
      compression = { start: bar.time, end: bar.time, lower: m.lower, upper: 2 * m.basis - m.lower };
      compressions.push(compression);
    } else if (count > MIN_COMPRESSION && compression) compression.end = bar.time;
    if (!m.squeeze) compression = undefined;
    if (bar.volume <= 0 || !(m.atr > 0)) continue;
    const push = (event: SetupActivity) => {
      if (i - last[event.kind] < spacing[event.kind]) return false;
      activity.push(event); last[event.kind] = i;
      return true;
    };
    if (priorCount >= MIN_COMPRESSION && !m.squeeze && relative >= 1.3
      && push({ time: bar.time, price: bar.close, side: bar.close >= m.basis ? "bull" : "bear",
        kind: "release", strength: relative, detail: `Compression released after ${priorCount} bars · ${relative.toFixed(1)}× volume` })) continue;
    const lookback = bars.slice(i - 20, i), high = Math.max(...lookback.map(b => b.high)), low = Math.min(...lookback.map(b => b.low));
    const up = bar.close > high + m.atr * .25 && m.trend > 0, down = bar.close < low - m.atr * .25 && m.trend < 0;
    if ((up || down) && relative >= 1.5) {
      const direction = up ? "bull" : "bear", price = up ? high : low;
      if (push({ time: bar.time, price: bar.close, side: direction, kind: "breakout", strength: relative,
        detail: `${up ? "20-bar high cleared" : "20-bar low broken"} with the trend · ${relative.toFixed(1)}× volume` })) {
        const level: SetupLevel = { start: bar.time, end: bar.time, price, side: direction };
        levels.push(level); active.set(level, i);
        continue;
      }
    }
    const range = bar.high - bar.low;
    const upperWick = bar.high - Math.max(bar.open, bar.close), lowerWick = Math.min(bar.open, bar.close) - bar.low;
    const reject = range > 0 && relative >= 2 && (bar.high >= high && upperWick / range >= .5 ? "bear"
      : bar.low <= low && lowerWick / range >= .5 ? "bull" : null);
    if (reject && push({ time: bar.time, price: reject === "bull" ? bar.low : bar.high, side: reject,
      kind: "rejection", strength: relative, detail: `High-volume ${reject === "bull" ? "lower" : "upper"} rejection · ${relative.toFixed(1)}× volume` })) continue;
    const side: SetupSide = bar.close >= bar.open ? "bull" : "bear";
    if (relative >= 3 && bar.volume >= Math.max(...lookback.map(b => b.volume))) push({ time: bar.time, price: bar.close, side, kind: "volume",
      strength: relative, detail: `Volume ${relative.toFixed(1)}× prior 20-bar average, a 20-bar high` });
  }
  return { activity, compressions, levels };
}
