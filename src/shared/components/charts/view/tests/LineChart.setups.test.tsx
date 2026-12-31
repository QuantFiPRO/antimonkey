import { describe, expect, it } from "vitest";
import { data, props, renderLineChart, rendererHarness, gradientOf } from "../lineChartRenderHarness";
import { MARKET_UP } from "@/shared/support/theme/market/marketColors";
import { LIQUIDITY_UPPER } from "../../render/model/marks/setupStudies";
import type { ChartOverlay } from "../../render/model/types";

/** SNIP v8 fills its ribbon with a flat translucent trend colour, not a gradient. */
const isRibbonFill = (c: { op: string; fill?: unknown }) => c.op === "fill" && typeof c.fill === "string"
  && c.fill.startsWith(MARKET_UP) && c.fill.length === MARKET_UP.length + 2;

const overlays: ChartOverlay[] = [{
  label: "SNIP", color: MARKET_UP, data, sameScale: true, formatValue: String,
  study: { kind: "sniper", ribbon: data.map(p => ({ time: p.x, fast: p.y + 0.3, mid: p.y, slow: p.y - 0.3, trend: 1 })),
    activity: [{ time: data[1].x, price: data[1].y, side: "bull", kind: "volume", strength: 3, detail: "Volume 3.0× prior 20-bar average" },
      { time: data[2].x, price: data[2].y, side: "bear", kind: "breakout", strength: 2, detail: "20-bar low broken" }],
    compressions: [{ start: data[0].x, end: data[1].x, lower: 8.5, upper: 9.5 }],
    levels: [{ start: data[1].x, end: data[2].x, price: 9.2, side: "bull" }],
    signals: [{ time: data[1].x, side: "bull", price: data[1].y, score: 6, reason: "Squeeze breakout" }] },
}, {
  label: "Liquidity", color: LIQUIDITY_UPPER, data, sameScale: true, formatValue: String,
  study: { kind: "liquidity", zones: [{ pivotTime: data[0].x - 86_400_000, confirmedAt: data[1].x, end: data[2].x,
    lower: 9.4, upper: 9.8, level: 9.8, side: "bear", strength: 3, sweptAt: data[2].x }] },
}];

describe("setup study canvas composition", () => {
  it.each([[900, 480], [360, 300]])("paints ribbon behind price, markers above it, and both in export at %ix%i", (width, height) => {
    const h = rendererHarness(width, height, true);
    renderLineChart({ ...props(h), overlays });
    const cleanup = h.mount();
    const verify = () => {
      const ribbon = h.commands.findIndex(isRibbonFill);
      const price = h.commands.findIndex(c => c.op === "arc" && c.args[2] === 3);
      const signal = h.commands.findIndex(c => c.op === "fill" && c.fill === MARKET_UP && c.path?.length === 4);
      expect(ribbon).toBeGreaterThanOrEqual(0);
      expect(signal).toBeGreaterThan(price);
      expect(ribbon).toBeLessThan(price);
      expect(h.commands.some(c => c.op === "stroke" && c.stroke === LIQUIDITY_UPPER)).toBe(true);
      // No gauge, narrative callouts, side axis or price-filling gradient.
      expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "SNIP")).toBe(false);
      expect(h.commands.some(c => c.op === "fillRect" && gradientOf(c.fill)?.stops?.some(([, color]) => color.startsWith(LIQUIDITY_UPPER)))).toBe(true);
    };
    verify();
    h.commands.length = 0; h.paintExport(); verify();
    h.commands.length = 0; h.resize(width - 20, height - 10); verify();
    cleanup.forEach(fn => fn());
  });
  it("shows event details only at their actual bars, and no zone before confirmation", () => {
    const h = rendererHarness();
    renderLineChart({ ...props(h), xScaleMode: "index", overlays });
    const cleanup = h.mount();
    h.commands.length = 0; h.hover(80, 49);
    expect(h.commands.some(c => c.op === "fillText" && String(c.args[0]).includes("LIQ"))).toBe(false);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "SNIP bull")).toBe(false);
    h.commands.length = 0; h.hover(80, 465);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "SNIP bull")).toBe(true);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "SNIP volume")).toBe(true);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "LIQ upper")).toBe(true);
    h.commands.length = 0; h.hover(80, 880);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "SNIP bull")).toBe(false);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "LIQ swept")).toBe(true);
    cleanup.forEach(fn => fn());
  });
  it("caps long-range ribbon paint work to screen columns and preserves logarithmic/export transforms", () => {
    const h = rendererHarness(360, 300, true), count = 6000;
    const dense = Array.from({ length: count }, (_, i) => ({ x: data[0].x + i * 86_400_000, y: 8 + i / count }));
    const study: ChartOverlay = { ...overlays[0], data: dense, study: { kind: "sniper",
      ribbon: dense.map(p => ({ time: p.x, fast: p.y + .2, mid: p.y, slow: p.y - .2, trend: 1 })) } };
    renderLineChart({ ...props(h), data: dense, overlays: [study], xScaleMode: "index", logScale: true, rangeLabel: "MAX" });
    const cleanup = h.mount();
    const fills = h.commands.filter(isRibbonFill);
    expect(fills.length).toBeGreaterThan(0); expect(fills.length).toBeLessThanOrEqual(360);
    for (const fill of fills) expect((fill.path ?? []).flatMap(step => step.args).every(Number.isFinite)).toBe(true);
    h.commands.length = 0; h.paintExport();
    expect(h.commands.some(isRibbonFill)).toBe(true);
    cleanup.forEach(fn => fn());
  });
});
