import { describe, expect, it } from "vitest";
import seed from "@/shared/data/market/uamyChartSeed.json";
import type { ChartBar, ChartSnapshot } from "../../series/chartSeriesTiers";
import { sniperV8 } from "./sniperV8";
import { aggregateFiveMinutes, barCloseTime, sniperContexts } from "./studyContext";
import { setupOverlays } from "./setupOverlays";
import { rsi } from "./studyMath";

const snapshot = seed as ChartSnapshot;
const bar = (i: number): ChartBar => ({ time: Date.parse("2025-01-02T14:30Z") + i * 86_400_000,
  open: 100, high: i === 520 ? 120 : 101, low: 99, close: 100, volume: 1000 + Math.sin(i / 7) * 80 });
const fixture = () => Array.from({ length: 550 }, (_, i) => bar(i));


describe("Sniper V8 causal inputs and events", () => {
  it("keeps flat-market RSI neutral and does not signal without volume", () => {
    const bars = fixture().map(b => ({ ...b, high: 101, volume: 0 }));
    expect(rsi(bars).slice(14).every(value => value === 50)).toBe(true);
    expect(sniperV8(bars, bars, "1d", bars.at(-1)!.time + 86_400_000).signals).toEqual([]);
  });
  it("cannot use today's daily close in an intraday morning decision", () => {
    const daily = snapshot.tiers["1d"].slice(-260), last = daily.at(-1)!;
    const local = [{ ...last, time: last.time + 60_000 }];
    const original = sniperContexts(local, daily, "1m", snapshot.generatedAt);
    const changed = daily.map((b, i) => i === daily.length - 1 ? { ...b, close: b.close * 10, high: b.high * 10, volume: 1e12 } : b);
    expect(sniperContexts(local, changed, "1m", snapshot.generatedAt)).toEqual(original);
    const afterClose = [{ ...last, time: barCloseTime(last, "1d") + 60_000 }];
    expect(sniperContexts(afterClose, changed, "1m", snapshot.generatedAt)[0].sma200)
      .not.toBe(sniperContexts(afterClose, daily, "1m", snapshot.generatedAt)[0].sma200);
  });
  it("does not rewrite prior signals when future prices are appended", () => {
    const daily = snapshot.tiers["1d"];
    const full = sniperV8(daily, daily, "1d", snapshot.generatedAt);
    expect(full.signals.length).toBeGreaterThan(0);
    for (const n of [daily.length - 100, daily.length - 40]) {
      const past = daily.slice(0, n), at = barCloseTime(past.at(-1)!, "1d");
      expect(sniperV8(past, daily, "1d", at).signals).toEqual(full.signals.filter(signal => signal.time <= past.at(-1)!.time));
    }
    for (const side of ["bull", "bear"] as const) {
      const signals = full.signals.filter(signal => signal.side === side);
      for (let i = 1; i < signals.length; i++) {
        const from = daily.findIndex(bar => bar.time === signals[i - 1].time), to = daily.findIndex(bar => bar.time === signals[i].time);
        expect(to - from).toBeGreaterThanOrEqual(10);
        expect(full.readings.some(r => r.time > signals[i - 1].time && r.time < signals[i].time
          && (side === "bull" ? r.bullScore < r.bullThreshold : r.bearScore < r.bearThreshold))).toBe(true);
      }
    }
  });
});

describe("dashboard setup adapter", () => {
  it("calculates across full same-resolution history, then clips to the requested range", () => {
    const bars = snapshot.tiers["1d"].slice(-100), visible = bars.map(b => ({ x: b.time, y: b.close }));
    const selected = new Set(["sniper"]);
    const large = setupOverlays({ selected, visible, bars, snapshot, resolution: "1d", fiveMinuteCandles: false });
    const small = setupOverlays({ selected, visible: visible.slice(-40), bars: bars.slice(-40), snapshot, resolution: "1d", fiveMinuteCandles: false });
    expect(small[0].study?.ribbon).toEqual(large[0].study?.ribbon?.filter(p => p.time >= visible.at(-40)!.x));
    expect(small[0].study?.signals).toEqual(large[0].study?.signals?.filter(p => p.time >= visible.at(-40)!.x));
  });
  it("aggregates real 1m OHLCV into 5m candles and excludes the unfinished bucket", () => {
    const bars = Array.from({ length: 600 }, (_, i) => ({ ...bar(i), time: 300_000 + i * 60_000,
      open: 100 + i / 10, close: 100.2 + i / 10, high: 101 + i / 10, low: 99 + i / 10, volume: 10 }));
    expect(aggregateFiveMinutes(bars)[0]).toMatchObject({ time: 300_000, volume: 50 });
    expect(aggregateFiveMinutes(bars)[0].close).toBeCloseTo(100.6);
    const snap: ChartSnapshot = { ...snapshot, generatedAt: bars.at(-1)!.time, tiers: { ...snapshot.tiers, "1m": bars, "1d": [] } };
    const visible = aggregateFiveMinutes(bars).map(b => ({ x: b.time, y: b.close }));
    const overlays = setupOverlays({ selected: new Set(["sniper"]), bars, snapshot: snap, visible, resolution: "1m", fiveMinuteCandles: true });
    expect(overlays[0].study?.ribbon?.length).toBeGreaterThan(0);
    expect(overlays[0].study?.ribbon?.at(-1)?.time).toBe(visible.at(-2)!.x);
    expect(overlays[0].study?.signals).toEqual([]);
  });
});
