// SNIP v8, the owner's UAMY Sniper (@USAC_Bull), evolved from v6.0/v7.
// V8 keeps the v6 scoring and cuts noise: setups must agree with the higher-timeframe
// trend unless they clear the threshold by a wide margin, and activity marks are rarer.
import type { ChartBar, ChartResolution } from "../../series/chartSeriesTiers";
import type { RibbonPoint, SetupSignal } from "./studyTypes";
import { sniperContexts, STUDY_INTERVAL } from "./studyContext";
import { sniperMetrics } from "./sniperMetrics";
import { sniperStructure } from "./sniperStructure";
import { sniperActivity } from "./sniperActivity";
import { etSessionKey } from "../moving/movingAverages";

export const SNIPER_VERSION = 8;
/** Score margin that lets a setup fire against the higher-timeframe trend. */
const COUNTER_TREND_MARGIN = 2;

export interface SniperReading {
  time: number;
  bullScore: number;
  bearScore: number;
  bullThreshold: number;
  bearThreshold: number;
}

/** Completed, same-resolution OHLCV only; no projections, synthetic bars, manual short-volume feed or price floor. */
export function sniperV8(bars: readonly ChartBar[], daily: readonly ChartBar[], resolution: ChartResolution, now: number) {
  const metrics = sniperMetrics(bars), structure = sniperStructure(bars, metrics);
  const contexts = sniperContexts(bars, daily, resolution, now);
  const ribbon: RibbonPoint[] = [], signals: SetupSignal[] = [], readings: SniperReading[] = [];
  const minutes = STUDY_INTERVAL[resolution] / 60_000;
  const cooldown = Math.max(3, Math.floor(10 * Math.min(1440 / minutes, 24)));
  const exhaustionWindow = Math.max(10, Math.round(Math.max(20 / 6, Math.min(20 * 8, 20 * 240 / minutes))));
  const half = Math.floor(exhaustionWindow / 2);
  let squeezeCount = 0, bullArmed = true, bearArmed = true, lastBull = -Infinity, lastBear = -Infinity;
  const squeezeMin = Math.max(5, Math.round(Math.max(8 / 6, Math.min(8 * 8, 8 * 240 / minutes))));
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i], m = metrics[i], prev = metrics[i - 1], context = contexts[i], s = structure[i];
    if (Number.isFinite(m.slow)) ribbon.push({ time: bar.time, fast: m.fast, mid: m.mid, slow: m.slow, trend: m.trend });
    squeezeCount = m.squeeze ? squeezeCount + 1 : 0;
    if (i < Math.max(69, exhaustionWindow) || !(m.atr > 0) || bar.volume <= 0) continue;
    const prior = bars[i - 1], old = bars[i - exhaustionWindow], halfway = bars[i - half];
    const recent = bar.close - halfway.close, older = halfway.close - old.close;
    const bullExhaust = older > m.atr * 2.5 && recent >= 0 && recent < older * 0.4 && bar.close > m.mid
      || metrics.slice(i - 4, i + 1).some(v => v.rsi > 75) && m.rsi < prev.rsi && prev.rsi < metrics[i - 2].rsi && m.rsi > 50 && bar.close > m.slow;
    const bearExhaust = older < -m.atr * 2.5 && recent <= 0 && Math.abs(recent) < Math.abs(older) * 0.4 && bar.close < m.mid
      || metrics.slice(i - 4, i + 1).some(v => v.rsi < 25) && m.rsi > prev.rsi && prev.rsi > metrics[i - 2].rsi && m.rsi < 45 && bar.close < m.slow;
    const sqBull = prev.squeeze && !m.squeeze && bar.close > m.basis;
    const sqBear = prev.squeeze && !m.squeeze && bar.close < m.basis && bar.close < bar.open;
    const coiled = squeezeCount >= squeezeMin && m.volDry;
    const near200 = Number.isFinite(context.sma200) && bar.low <= context.sma200 + m.atr * 0.5 && bar.close > context.sma200;
    const below200 = bar.close < context.sma200;
    const reject200 = below200 && bar.high >= context.sma200 - m.atr * 0.5 && bar.close < bar.open;
    const newSession = resolution !== "1d" && etSessionKey(bar.time) !== etSessionKey(prior.time);
    const gapRecovery = newSession && bar.open < prior.close - m.atr * 1.5 && bar.close > bar.open && m.position > 0.6;
    const gapFade = newSession && bar.open > prior.close + m.atr * 1.5 && bar.close < bar.open;
    const wide = bar.high - bar.low > m.atr * 2.5;
    let bull = (sqBull ? 3.5 : coiled && m.position > 0.6 ? 1.5 : 0)
      + (context.regime === "MARKUP" ? 2 : context.regime === "ACCUMULATION" ? 0.5 : 0)
      + (near200 ? 1.5 : 0) + (m.rsi < 30 ? 1 : 0) + (m.rsi < 32 && m.relVol > 1.5 ? 1 : 0)
      + (m.obvUp ? 0.5 : 0) + (m.macd > 0 && prev.macd <= 0 ? 0.5 : 0) + (bearExhaust ? 2 : 0)
      + (s.bullOB ? 1 : 0) + s.bullDiv + (gapRecovery ? 0.5 : 0) + (context.trend > 0 ? 0.5 : 0);
    bull -= (bar.low <= m.lower && bar.close > m.lower ? 4 : 0) + (m.rsi > 70 ? 2.5 : 0)
      + (prev.rsi < 45 && m.rsi > prev.rsi && m.rsi < 50 ? 2 : 0) + (context.regime === "CHOP" ? 1.5 : 0)
      + (m.trend > 0 && context.regime !== "MARKUP" ? 1.5 : 0) + (m.cmf > 0.05 ? 1 : 0)
      + (m.position >= 0.75 && bar.close - prior.close > m.atr * 1.2 ? 1 : 0)
      + (m.position > 0.7 && wide && bar.close < m.mid ? 0.5 : 0);
    const euphoric = prior.close - bars[i - 5].close > m.atr * 4;
    let bear = (context.regime === "DISTRIBUTION" ? 2 : context.regime === "MARKDOWN" ? 1 : 0)
      + (below200 ? 1.5 : 0) + (m.relVol >= 2 && bar.close < bar.open ? 2.5 : 0) + (reject200 ? 2 : 0)
      + (bar.close < prior.low && bar.close < bar.open ? 1 : 0) + (wide && m.position <= 0.25 ? 1 : 0)
      + (sqBear ? 2.5 : coiled && m.position < 0.4 ? 1 : 0) + (bullExhaust ? 2 : 0)
      + (s.bearOB ? 1.5 : 0) + s.bearDiv + (gapFade ? 1 : 0) + (context.trend < 0 ? 1 : 0)
      + (m.cmf < -0.05 ? 0.5 : 0) + (!m.obvUp ? 0.5 : 0);
    bear -= (euphoric ? 2 : 0) + (context.regime === "MARKUP" ? 2 : 0)
      + (bar.close > context.sma200 * 1.5 ? 1.5 : 0);
    const noise = minutes < 60 ? 1 : 0;
    const bullThreshold = 5 + noise + (context.trend < 0 ? 1.5 : 0);
    const bearThreshold = 7 + noise + (context.trend > 0 ? 1.5 : 0);
    const bullRaw = bull >= bullThreshold, bearRaw = bear >= bearThreshold;
    readings.push({ time: bar.time, bullScore: bull, bearScore: bear, bullThreshold, bearThreshold });
    if (!bullRaw) bullArmed = true;
    if (!bearRaw) bearArmed = true;
    // Directional confirmation prevents oversold-only knife catches and selling a still-rising bar.
    const bullConfirmed = bar.close > bar.open && (bar.close > prior.high || bar.close > m.mid && prior.close <= prev.mid);
    const bearConfirmed = bar.close < bar.open && (bar.close < prior.low || bar.close < m.mid && prior.close >= prev.mid);
    const bullAligned = context.trend >= 0 && m.trend >= 0 || bull - bullThreshold >= COUNTER_TREND_MARGIN;
    const bearAligned = context.trend <= 0 && m.trend <= 0 || bear - bearThreshold >= COUNTER_TREND_MARGIN;
    const bullCandidate = bullRaw && bullArmed && bullConfirmed && bullAligned && i - lastBull >= cooldown && bar.close - m.mid < m.atr * 3;
    const bearCandidate = bearRaw && bearArmed && bearConfirmed && bearAligned && i - lastBear >= cooldown;
    if (bullCandidate && (!bearCandidate || bull - bullThreshold >= bear - bearThreshold)) {
      signals.push({ time: bar.time, price: bar.low, side: "bull", score: bull,
        reason: sqBull ? "Squeeze breakout" : bearExhaust ? "Reversal confirmed" : "Strength confirmed" });
      lastBull = i; bullArmed = false;
    } else if (bearCandidate) {
      signals.push({ time: bar.time, price: bar.high, side: "bear", score: bear,
        reason: sqBear ? "Squeeze breakdown" : bullExhaust ? "Exhaustion confirmed" : "Structure break" });
      lastBear = i; bearArmed = false;
    }
  }
  return { ribbon, signals, readings, ...sniperActivity(bars, metrics) };
}
