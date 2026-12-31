import { describe, expect, it, vi } from "vitest";
import { cadenceAxis, cadenceObservations, drawIRCadenceChart, type IRCadenceView } from "../../../views/market/historical/IRCadenceChart";
import { CoordinateBridge } from "../../../../support/editing/annotations/geometry/coordinates";
import dashboard from "../../../../../desktop/shell/app/App.tsx?raw";
import options from "../../../views/market/options/OptionsFlow.tsx?raw";
import { PRICE_MARKER_SAFE_INSET } from "../../../../utils/chart/display/render/appearance/chartAppearance";
import { createCanvas } from "@napi-rs/canvas";
import { rsiDomain } from "../../../../utils/chart/indicators/chartIndicatorWindow";
import { renderLineChart, rendererHarness, gradientOf, data, props } from "../lineChartRenderHarness";
import dashboardState from "../../../../../desktop/dashboard/useDesktopDashboard.ts?raw";
import { CHART_RANGES } from "../../controls/dashboardChartSettings";

describe("chart overlays and dashboard ranges", () => {
  it("rolls higher-range Volume tooltips up by ET session, including a zero terminal bar or appended quote", () => {
    for (const rangeLabel of ["1W", "1M", "1Y", "MAX"]) {
      const h = rendererHarness(), bridge = new CoordinateBridge();
      const series = ["2026-10-12T13:30Z", "2026-10-13T13:30Z", "2026-10-14T19:59:30Z"].map(x => ({ x: Date.parse(x), y: 2.74 }));
      const volume = [{ x: series[0].x, y: 0 }, { x: Date.parse("2026-10-14T13:30Z"), y: 100 }, { x: Date.parse("2026-10-14T19:30Z"), y: 20_000_000 }, { x: Date.parse("2026-10-14T20:00Z"), y: 0 }];
      renderLineChart({ ...props(h), data: series, rangeLabel, annotationBridge: bridge, overlays: [{ label: "Volume", data: volume, color: "#6366f1", style: "bars", behindPrice: true, aggregateTooltipByDay: true, formatValue: value => value.toLocaleString("en-US") }] });
      const cleanup = h.mount();
      const hover = (index: number) => {
        h.commands.length = 0; const p = series[index], frame = bridge.current!;
        h.hover(80, Math.max(frame.plot.x + 0.01, Math.min(frame.plot.x + frame.plot.width - 0.01, frame.project({ time: p.x, price: p.y }).x)));
      };
      hover(2);
      expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "20,000,100" && c.font.startsWith("600 11px")), `${rangeLabel}: ${h.commands.filter(c => c.op === "fillText").map(c => `${c.args[0]} [${c.font}]`).join("; ")}`).toBe(true);
      hover(0); expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "0" && c.font.startsWith("600 11px"))).toBe(true);
      hover(1); expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "Volume" && c.font === "11px 'Segoe UI', system-ui, sans-serif")).toBe(false);
      cleanup.forEach(fn => fn());
    }
  });
  it("keeps ENG behind price without a separate lane or gutter, and missing posting dates absent from hover", () => {
    const h = rendererHarness();
    let insets: unknown;
    renderLineChart({ ...props(h), onPlotInsets: value => { insets = value; }, overlays: [{ data: [data[0]], color: "#1d9bf0", label: "Engagements",
      style: "bars", daily: true, behindPrice: true, compactScale: true, heightShare: 0.4, formatValue: String }] });
    const cleanup = h.mount();
    expect(insets).toEqual({ left: 48, right: 18 });
    const bar = h.commands.findIndex(c => c.op === "fillRect" && c.fill === "#1d9bf025");
    const price = h.commands.findIndex(c => c.op === "arc" && c.args[2] === 3);
    expect(bar).toBeGreaterThanOrEqual(0); expect(bar).toBeLessThan(price);
    h.commands.length = 0; h.hover();
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "Engagements")).toBe(false);
    cleanup.forEach(fn => fn());
  });
  it.each([[900, 480], [360, 300]])("colors RSI extremes at their crossings and keeps compact guides in live/export at %ix%i", (width, height) => {
    const canvas = createCanvas(width, height), native = canvas.getContext("2d");
    const h = rendererHarness(width, height, true, native as unknown as CanvasRenderingContext2D);
    const bridge = new CoordinateBridge();
    const rsi = [10, 10, 50, 50, 90, 90, 10, 10].map((y, i) => ({ x: data[0].x + i * 86_400_000, y }));
    renderLineChart({ ...props(h), data: rsi.map(p => ({ ...p, y: 8 })), xScaleMode: "index", rangeLabel: "1M",
      formatValue: v => `$${v}`, yDomain: [0, 20], annotationBridge: bridge, yAxisSide: "right", showGridLines: false,
      overlays: [{ label: "RSI", data: rsi, color: "#818cf8", formatValue: String, lane: true,
        domain: rsiDomain(rsi), refLines: [15, 30, 70, 85], laneWeight: 3, lineWidth: 3, lastValueTag: true }] });
    const cleanup = h.mount();
    const stroke = h.commands.find(c => c.op === "stroke" && gradientOf(c.stroke)?.stops?.some(([, color]) => color === "#C80000"))!;
    const gradient = gradientOf(stroke.stroke);
    const span = gradient.args[3] - gradient.args[1], domain = rsiDomain(rsi);
    const top = gradient.args[1] + (100 - domain[1]) / 100 * span;
    const bottom = gradient.args[1] + (100 - domain[0]) / 100 * span;
    expect(top - (bridge.current!.plot.y + bridge.current!.plot.height)).toBeCloseTo(2);
    const labels = h.commands.filter(c => c.op === "fillText").map(c => c.args[0]);
    for (const tick of ["15", "30", "70", "85"]) expect(labels).toContain(tick);
    expect(labels).not.toContain("100"); expect(labels).not.toContain("$0"); expect(labels).toContain("$5");
    expect(h.commands.filter(c => c.op === "stroke" && c.path?.length === 2 &&
      Number(c.path[0].args[1]) > top && Number(c.path[0].args[1]) < bottom &&
      c.path[0].args[1] === c.path[1].args[1] && c.path[1].args[0] === width - 50)).toHaveLength(4);
    const points = stroke.path!.map(p => p.args.map(Number));
    const exported = createCanvas(width * 4, height * 4), exportCtx = exported.getContext("2d");
    exportCtx.scale(4, 4);
    h.paintExport(exportCtx as unknown as CanvasRenderingContext2D);
    // Flat runs and diagonal crossings both take their color from the actual
    // interpolated RSI value, including a segment crossing both thresholds.
    for (const [segment, fraction, rgb] of [[0, .5, [68, 220, 164]], [2, .5, [129, 140, 248]],
      [4, .5, [213, 7, 7]], [5, .125, [181, 0, 0]], [5, .5, [129, 140, 248]], [5, .875, [42, 185, 133]]] as const) {
      const x = points[segment][0] + (points[segment + 1][0] - points[segment][0]) * fraction;
      const y = points[segment][1] + (points[segment + 1][1] - points[segment][1]) * fraction;
      for (const [ctx, scale] of [[native, 1], [exportCtx, 4]] as const) {
        const pixel = ctx.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data;
        for (let channel = 0; channel < 3; channel++) expect(Math.abs(pixel[channel] - rgb[channel])).toBeLessThanOrEqual(7);
      }
    }
    h.commands.length = 0; h.paintExport();
    const exportStroke = h.commands.find(c => c.op === "stroke" && gradientOf(c.stroke)?.stops?.some(([, color]) => color === "#C80000"))!;
    expect(exportStroke.path).toEqual(stroke.path);
    expect(gradientOf(exportStroke.stroke).stops).toEqual(gradient.stops);
    const exportLabels = h.commands.filter(c => c.op === "fillText").map(c => c.args[0]);
    expect(exportLabels).toEqual(labels);
    cleanup.forEach(fn => fn());
  });
  it.each([[0, 100], [2, 98]])("fills only RSI excursions and preserves absolute depth colors on domain %i–%i", (min, max) => {
    const width = 900, height = 480;
    const canvas = createCanvas(width, height), native = canvas.getContext("2d");
    const h = rendererHarness(width, height, true, native as unknown as CanvasRenderingContext2D);
    const series = [5, 5, 15, 15, 25, 25, 50, 50, 75, 75, 85, 85, 95, 95, 50, 50]
      .map((y, i) => ({ x: data[0].x + i * 86_400_000, y }));
    renderLineChart({ ...props(h), data: series.map(p => ({ ...p, y: 8 })), xScaleMode: "index", rangeLabel: "1M", showGridLines: false,
      overlays: [{ label: "RSI", data: series, color: "#818cf8", formatValue: String,
        lane: true, domain: [min, max], refLines: [15, 30, 70, 85], laneWeight: 3, lineWidth: 3 }] });
    const cleanup = h.mount();
    const stroke = h.commands.find(c => c.op === "stroke" && gradientOf(c.stroke)?.stops?.some(([, color]) => color === "#C80000"))!;
    const gradient = gradientOf(stroke.stroke), points = stroke.path!.map(p => p.args.map(Number));
    const exported = createCanvas(width * 4, height * 4), exportCtx = exported.getContext("2d");
    exportCtx.scale(4, 4); h.paintExport(exportCtx as unknown as CanvasRenderingContext2D);
    const sample = (segment: number, value: number, ctx = native, scale = 1) => {
      const x = (points[segment][0] + points[segment + 1][0]) / 2;
      const y = gradient.args[1] + (100 - value) / 100 * (gradient.args[3] - gradient.args[1]);
      return [...ctx.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data];
    };
    // Distinct intensities at 75, 85 and 95, without mixing in pink.
    const reds = [sample(8, 75), sample(10, 85), sample(12, 95)];
    expect(reds[0][0]).toBeLessThan(reds[1][0]); expect(reds[1][0]).toBeLessThan(reds[2][0]);
    for (const pixel of reds) { expect(pixel[1]).toBeLessThan(25); expect(pixel[2]).toBeLessThan(25); }
    const greens = [sample(4, 25), sample(2, 15), sample(0, 5)];
    expect(greens[0][1]).toBeLessThan(greens[1][1]); expect(greens[1][1]).toBeLessThan(greens[2][1]);
    expect(sample(12, 90)[3]).toBeGreaterThan(sample(12, 80)[3]);
    expect(sample(0, 10)[3]).toBeGreaterThan(sample(0, 20)[3]);
    for (const [segment, value] of [[6, 80], [6, 20], [12, 60], [8, 80], [4, 20]]) expect(sample(segment, value)[3]).toBe(0);
    for (const [segment, value] of [[12, 80], [12, 90], [0, 10], [0, 20]]) {
      const live = sample(segment, value), large = sample(segment, value, exportCtx, 4);
      expect(live[3]).toBeGreaterThan(0);
      for (let channel = 0; channel < 4; channel++) expect(Math.abs(live[channel] - large[channel])).toBeLessThanOrEqual(5);
    }
    cleanup.forEach(fn => fn());
  });
  it("keeps RSI rules on the shared background and renders dates only below the IR lane", () => {
    const h = rendererHarness(900, 480, true);
    const cadence: IRCadenceView = { startKey: "2026-10-09", endKey: "2026-10-14", points: data.map(p => ({ dateKey: new Date(p.x).toISOString().slice(0, 10), posts7: 3, activeDays7: 2, maxStreak7: 2, dayStreak: 1, close: 8, dma20: 7,
      above20Dma: true, state: "WATCH", threeDayStreak: false, hotStart: false, saturationStart: false })) };
    renderLineChart({ ...props(h), cadence, overlays: [{ label: "RSI", data: data.map(p => ({ ...p, y: 50 })), color: "#818cf8", formatValue: String,
      lane: true, domain: [20, 80], refLines: [30, 70] }] });
    const cleanup = h.mount();
    expect(h.commands.some(c => c.op === "fillRect" && c.fill === "#080b11")).toBe(false);
    expect(h.commands.filter(c => c.op === "fillText" && c.args[0] === "IR CADENCE")).toHaveLength(1);
    const labels = h.commands.filter(c => c.op === "fillText" && /^Oct \d+$/.test(String(c.args[0])));
    expect(labels).toHaveLength(3); expect(labels.every(c => Number(c.args[2]) > 440)).toBe(true);
    const rsiTop = Number(h.commands.find(c => c.op === "fillText" && c.args[0] === "RSI")!.args[2]) - 10;
    const irTop = Number(h.commands.find(c => c.op === "fillText" && c.args[0] === "IR CADENCE")!.args[2]) - 19;
    const rules = h.commands.filter(c => c.op === "stroke" && c.path?.length === 2 && c.path[0].op === "moveTo" && c.path[1].op === "lineTo");
    for (const top of [rsiTop + 0.5, irTop]) expect(rules.some(c => c.path![0].args[1] === top && c.path![1].args[1] === top)).toBe(false);
    h.commands.length = 0; h.hover(400);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "7D posts")).toBe(true);
    cleanup.forEach(fn => fn());
  });
  it("fits IR count ticks to actual observations and gives every point a larger marker", () => {
    expect(cadenceAxis(3)).toMatchObject({ min: 0, max: 3.24, ticks: [0, 1, 2, 3] });
    for (const peak of [0, 1, 2, 3, 7, 12, 39]) {
      const axis = cadenceAxis(peak);
      expect(axis.max).toBeCloseTo(Math.max(1, peak) * 1.08);
      expect(axis.ticks.every(tick => Number.isInteger(tick) && tick >= 0 && tick <= axis.max)).toBe(true);
      expect(axis.ticks.length).toBeLessThanOrEqual(5);
    }
    const h = rendererHarness(900, 480, true);
    const view: IRCadenceView = { startKey: "2026-10-12", endKey: "2026-10-14", points: [0, 3, 1].map((posts7, i) => ({ dateKey: `2026-10-${12 + i}`, posts7, state: "QUIET" } as IRCadenceView["points"][number])) };
    const observations = view.points.map((point, coordinate) => ({ point, coordinate }));
    drawIRCadenceChart(h.ctx, view, observations, { left: 48, right: 882, top: 300, height: 156 }, x => 48 + x * 417, view.points[1]);
    const circles = h.commands.filter(c => c.op === "arc");
    expect(circles).toHaveLength(3);
    expect(circles.map(c => c.args[2])).toEqual([2.75, 4, 2.75]);
    expect(h.commands.filter(c => c.op === "fillText" && /^\d+$/.test(String(c.args[0]))).map(c => c.args[0])).toEqual(["0", "1", "2", "3"]);
    const chartTop = 334, bottom = 446;
    expect(Number(circles[1].args[1])).toBeLessThan(chartTop + (bottom - chartTop) * 0.1);
  });
  it("aligns cadence trading dates with daily observations and preserves weekend calendar positions", () => {
    const view: IRCadenceView = { startKey: "2026-10-09", endKey: "2026-10-14", points: ["2026-10-09", "2026-10-10", "2026-10-11", "2026-10-12", "2026-10-14"].map(dateKey => ({ dateKey } as IRCadenceView["points"][number])) };
    const observations = cadenceObservations(view, data);
    expect(observations.map(p => p.coordinate)).toEqual([0, 1 / 3, 2 / 3, 1, 2]);
  });
  it("reserves enough canvas space for the full animated endpoint at several widths and ranges", () => {
    for (const width of [180, 400, 900]) for (const range of ["1W", "1M", "1D"]) {
      const h = rendererHarness(width);
      const series = range === "1D" ? [{ x: Date.parse("2026-10-14T13:30Z"), y: 8 }, { x: Date.parse("2026-10-14T19:59Z"), y: 9 }] : data;
      renderLineChart({ ...props(h), data: series, rangeLabel: range });
      const cleanup = h.mount();
      const dots = h.commands.filter(c => c.op === "arc" && c.args[2] === 6);
      expect(dots.length).toBeGreaterThan(0);
      expect(Number(dots[dots.length - 1].args[0]) + 18).toBeLessThanOrEqual(width);
      expect(width - Number(dots[dots.length - 1].args[0])).toBeLessThan(21); // inset plus the final unobserved minute
      expect(Number(dots[dots.length - 1].args[1]) - 18).toBeGreaterThanOrEqual(0);
      expect(h.commands.filter(c => c.op === "arc").every(c => Number(c.args[2]) <= 8)).toBe(true); // reduced motion
      cleanup.forEach(fn => fn());
    }
  });
  it("positions candle DOM markers in the safe area through a resize", () => {
    for (const priceStyle of ["candles"] as const) {
      const h = rendererHarness();
      const series = [{ x: Date.parse("2026-10-14T13:30Z"), y: 8, open: 8, high: 8, low: 8, close: 8 }, { x: Date.parse("2026-10-14T20:00Z"), y: 9, open: 8.8, high: 9, low: 8.8, close: 9 }];
      renderLineChart({ ...props(h), data: series, priceStyle, rangeLabel: "1D", live: true });
      const marker = { style: {} as Record<string, string> }; h.attachMarker(marker);
      const cleanup = h.mount(); h.resize(180, 160);
      expect(parseFloat(marker.style.left) + 18).toBeLessThanOrEqual(180);
      expect(parseFloat(marker.style.top) - 18).toBeGreaterThanOrEqual(0);
      expect(marker.style.visibility).toBe("visible"); cleanup.forEach(fn => fn());
    }
  });
  it("contains the canvas live halo without requiring reduced motion", () => {
    for (const width of [180, 900]) {
      const h = rendererHarness(width);
      let now = 0;
      vi.stubGlobal("window", { devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
      vi.stubGlobal("performance", { now: () => now });
      vi.stubGlobal("requestAnimationFrame", () => 1);
      renderLineChart({ ...props(h), live: true });
      const cleanup = h.mount(); now = 649; h.resize(width, 160);
      const pulse = h.commands.filter(c => c.op === "arc" && Number(c.args[2]) > 7).at(-1)!;
      expect(pulse).toBeDefined();
      expect(Number(pulse.args[0]) + Number(pulse.args[2]) + 0.75).toBeLessThan(width);
      expect(Number(pulse.args[1]) - Number(pulse.args[2]) - 0.75).toBeGreaterThan(0);
      expect(Number(pulse.args[0])).toBe(width - PRICE_MARKER_SAFE_INSET);
      cleanup.forEach(fn => fn());
    }
  });
  it("offers 15Y between 10Y and MAX, with the log axis available", () => {
    expect(CHART_RANGES.slice(-3)).toEqual(["10Y", "15Y", "MAX"]);
    expect(dashboardState).toMatch(/const LOG_RANGES: TimeRange\[\] = \[[^\]]*"10Y", "15Y", "MAX"\]/);
  });

  it("removes the dashboard Flow request graph while retaining the Options page", () => {
    for (const dead of ["loadFlowTape", "peekFlowTape", "OptionsFlowPane", "flowWindowForRange", "showOptionsFlow", "flowOn"]) expect(dashboard).not.toContain(dead);
    expect(dashboard).toContain('<OptionsFlow />'); expect(options).toContain("loadFlowTape");
  });
});
