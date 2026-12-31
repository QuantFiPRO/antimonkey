import { describe, expect, it } from "vitest";
import { visibleBollinger, visibleRsi, rsiDomain } from "./chartIndicatorWindow";
import { oscillatorOverlays, volumeOverlay } from "./chartOverlays";
import type { ChartBar } from "../series/chartSeries";

const bars = (spacing: number): ChartBar[] => Array.from({ length: 110 }, (_, index) => {
  const close = 12 + Math.sin(index / 4) + index * .03;
  return { time: 1_700_000_000_000 + index * spacing, open: close, high: close, low: close, close, volume: 100 };
});

describe("indicator calculation warmup", () => {
  it.each([60_000, 300_000, 900_000, 3_600_000, 86_400_000])("crops same-resolution RSI and BB to visible bars at %i ms", (spacing) => {
    const tier = bars(spacing);
    const visible = tier.slice(80, 100);
    const rsi = visibleRsi(tier, visible);
    const bands = visibleBollinger(tier, visible);
    expect(rsi[0].x).toBe(visible[0].time);
    expect(rsi.at(-1)?.x).toBe(visible.at(-1)?.time);
    expect(bands.basis[0].x).toBe(visible[0].time);
    expect(bands.upper.at(-1)?.x).toBe(visible.at(-1)?.time);
    expect(bands.lower).toHaveLength(visible.length);
  });
  it("does not fabricate early values when history is unavailable", () => {
    const visible = bars(60_000).slice(0, 25);
    expect(visibleRsi(visible, visible)[0].x).toBe(visible[14].time);
    expect(visibleBollinger(visible, visible).basis[0].x).toBe(visible[19].time);
  });
  it("keeps the 15/30/70/85 RSI guides in view and expands for real extremes", () => {
    expect(rsiDomain([{ y: 31 }, { y: 72 }])).toEqual([10, 90]);
    expect(rsiDomain([{ y: 15 }, { y: 85 }])).toEqual([10, 90]);
    expect(rsiDomain([{ y: 9 }, { y: 94 }])).toEqual([5, 100]);
    expect(rsiDomain([{ y: 0 }, { y: 100 }])).toEqual([0, 100]);
    expect(rsiDomain([])).toEqual([10, 90]);
  });
});

describe("shared dashboard overlays", () => {
  it("uses daily lookback for volume spikes and keeps intraday bars unhighlighted", () => {
    const dailyBars = bars(86_400_000);
    const visible = [{ ...dailyBars[8], volume: 600 }, dailyBars[9]];
    const inputs = { bars: visible, dailyBars, color: "#6366f1", formatValue: String };
    const daily = volumeOverlay({ ...inputs, intraday: false });
    expect(daily?.data).toEqual([
      { x: visible[0].time, y: 600, hl: 3 }, { x: visible[1].time, y: 100, hl: 0 },
    ]);
    expect(daily?.domain).toEqual([0, 648]);
    expect(daily?.aggregateTooltipByDay).toBe(true);
    const intraday = volumeOverlay({ ...inputs, intraday: true });
    expect(intraday?.data).toEqual(visible.map(bar => ({ x: bar.time, y: bar.volume })));
    expect(intraday?.aggregateTooltipByDay).toBe(false);
    expect(volumeOverlay({ ...inputs, bars: visible.slice(0, 1), intraday: true })).toBeNull();
  });

  it("keeps Bollinger lines ahead of the separate RSI lane", () => {
    const tier = bars(86_400_000);
    const overlays = oscillatorOverlays({
      tier, bars: tier.slice(80), active: { bb: true, rsi: true },
      colors: { bb: "band", bbBasis: "basis", rsi: "rsi" }, formatValue: String,
    });
    expect(overlays.map(({ label }) => label)).toEqual(["BB Upper", "BB Lower", "BB 20", "RSI"]);
    expect(overlays[2]).toMatchObject({ color: "basis", dashed: true, sameScale: true });
    expect(overlays[3]).toMatchObject({ lane: true, refLines: [15, 30, 70, 85] });
  });
});
