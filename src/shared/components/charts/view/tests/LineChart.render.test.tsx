import { testChartSessionRendering } from "../lineChartSessionCases";
import { describe,expect,it } from "vitest";
import { CoordinateBridge } from "../../../../support/editing/annotations/geometry/coordinates";
import { buildSessionModel,sessionFractionAt } from "../../../../utils/market/sessions/tradingSessions";
import { createCanvas } from "@napi-rs/canvas";
import { MARKET_DOWN,MARKET_UP } from "../../../../support/theme/market/marketColors";
import { renderLineChart,rendererHarness,gradientOf,isShade,SHADE,props } from "../lineChartRenderHarness";

describe("shared chart canvas", () => {
  it.each(["gradient", "line"] as const)("keeps regular %s red and after-hours green against its own close in live/export/resize", priceStyle => {
    const width = 900, height = 480, canvas = createCanvas(width, height), raster = canvas.getContext("2d");
    const h = rendererHarness(width, height, true, raster as unknown as CanvasRenderingContext2D), bridge = new CoordinateBridge();
    const series = [["08:00", 3.02], ["13:30", 3.02], ["15:00", 3.02], ["19:59", 2.85], ["20:01", 2.9], ["23:59", 2.9098]]
      .map(([time, y]) => ({ x: Date.parse(`2026-10-26T${time}Z`), y: Number(y) }));
    const close = Date.parse("2026-10-26T20:00Z");
    renderLineChart({ ...props(h), data: series, color: MARKET_DOWN, priceStyle, rangeLabel: "1D", sessionNow: Date.parse("2026-10-27T02:00Z"),
      regularClose: { price: 2.85, time: close }, annotationBridge: bridge, showGridLines: false, noYAxis: true });
    const cleanup = h.mount();
    const check = () => {
      expect(h.commands.filter(command => command.op === "drawImage")).toHaveLength(priceStyle === "gradient" ? 2 : 0);
      expect(h.commands.some(command => command.op === "stroke" && command.stroke === MARKET_UP)).toBe(true);
      expect(h.commands.some(command => command.op === "stroke" && command.stroke === MARKET_DOWN)).toBe(true);
      expect(h.commands.some(command => command.op === "arc" && command.fill === MARKET_UP && command.args[2] === 6)).toBe(true);
    };
    check();
    if (priceStyle === "gradient") {
      const sample = (first: number, last: number) => {
        const a = bridge.current!.project({ time: series[first].x, price: series[first].y });
        const b = bridge.current!.project({ time: series[last].x, price: series[last].y });
        return raster.getImageData(Math.floor((a.x + b.x) / 2), Math.floor((a.y + b.y) / 2 + 10), 1, 1).data;
      };
      const regular = sample(1, 2), after = sample(4, 5);
      expect(regular[0]).toBeGreaterThan(regular[1]);
      expect(after[1]).toBeGreaterThan(after[0]);
    }
    const livePixels = raster.getImageData(0, 0, width, height).data;
    raster.clearRect(0, 0, width, height);
    h.commands.length = 0; h.paintExport(); check();
    const exportPixels = raster.getImageData(0, 0, width, height).data;
    let maxDifference = 0;
    for (let i = 0; i < livePixels.length; i += 4) for (let c = 0; c < 3; c++) {
      const a = Math.round(livePixels[i + c] * livePixels[i + 3] / 255);
      const b = Math.round(exportPixels[i + c] * exportPixels[i + 3] / 255);
      maxDifference = Math.max(maxDifference, Math.abs(a - b));
    }
    expect(maxDifference).toBeLessThanOrEqual(1);
    h.commands.length = 0; h.resize(360, 240); check();
    cleanup.forEach(fn => fn());
  });
  it("draws the live line marker at the final stroked vertex after resize", () => {
    const h = rendererHarness(900, 480, true);
    const data = [{ x: Date.parse("2026-10-14T13:30Z"), y: 2.74, open: 2.76, high: 2.8, low: 2.7 }, { x: Date.parse("2026-10-14T13:31Z"), y: 2.68, open: 2.7, high: 2.72, low: 2.64 }];
    renderLineChart({ data, color: "#C80000", label: "UAMY", formatValue: String, canvasRef: { current: h.canvas }, live: true, rangeLabel: "1D", priceStyle: "line" });
    const cleanup = h.mount();
    for (const [width, height] of [[900, 480], [360, 240]]) {
      h.commands.length = 0; h.resize(width, height);
      const stroke = h.commands.find(command => command.op === "stroke" && command.stroke === "#C80000" && command.path?.some(part => part.op === "lineTo"));
      const end = stroke?.path?.filter(part => part.op === "lineTo").at(-1)?.args;
      const dot = h.commands.find(command => command.op === "arc" && command.args[2] === 3);
      expect(end).toBeDefined(); expect(dot?.args.slice(0, 2)).toEqual(end);
    }
    cleanup.forEach(fn => fn());
  });
  it.each(["#C80000", "#34d399"].flatMap(color => [[color, undefined], [color, [2.5, 3.3]]] as const))(
    "preserves local %s brightness after a $3.15 to $2.79 decline in live and 4K export (domain %s)", (color, yDomain) => {
    const width = 960, height = 480, canvas = createCanvas(width, height), native = canvas.getContext("2d");
    const h = rendererHarness(width, height, false, native as unknown as CanvasRenderingContext2D);
    const bridge = new CoordinateBridge();
    const data = Array.from({ length: 390 }, (_, i) => ({ x: Date.parse("2026-10-14T13:30Z") + i * 60_000,
      y: i < 60 ? 3.15 : i >= 330 ? 2.79 : 3.15 - (i - 60) / 270 * 0.36 }));
    renderLineChart({ data, color, label: "UAMY", formatValue: String, canvasRef: { current: h.canvas },
      hideLabel: true, hideValue: true, showDateAxis: true, noYAxis: true, showGridLines: false, watermarkLabel: "", interactive: false,
      rangeLabel: "1D", sessionNow: Date.parse("2026-10-14T19:00Z"), annotationBridge: bridge, yDomain: yDomain as [number, number] | undefined });
    const cleanup = h.mount();
    const exported = createCanvas(3840, 1920), exportCtx = exported.getContext("2d");
    exportCtx.scale(4, 4);
    h.paintExport(exportCtx as unknown as CanvasRenderingContext2D);
    const energy = (ctx: typeof native, x: number, y: number) => {
      const p = ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
      return Math.round(Math.max(p[0], p[1], p[2]) * p[3] / 255);
    };
    const points = data.map(point => bridge.current!.project({ time: point.x, price: point.y }));
    // The default axis leaves ~20px beneath its lowest price. Check inside
    // that pane; the explicit domain also permits a deeper fade sample.
    for (const depth of yDomain ? [6, 12, 24] : [6, 12]) {
      const samples = [[0, 59], [330, 389]].map(([index, end]) => {
        const x = (points[index].x + points[end].x) / 2, y = points[index].y + depth;
        const live = energy(native, x, y), large = energy(exportCtx, x * 4, y * 4);
        expect(live).toBeGreaterThan(30);
        expect(Math.abs(live - large)).toBeLessThanOrEqual(2);
        return live;
      });
      expect(Math.abs(samples[0] - samples[1])).toBeLessThanOrEqual(1);
    }
    cleanup.forEach(fn => fn());
  });

  it("measures initialization and hover command generation for dense 1D data", () => {
    const h = rendererHarness();
    const data = Array.from({ length: 960 }, (_, i) => ({ x: Date.parse("2026-10-14T08:00Z") + i * 60_000, y: 8 + Math.sin(i / 40) }));
    const start = performance.now();
    renderLineChart({ data, color: "#00cc66", label: "UAMY", formatValue: String, canvasRef: { current: h.canvas },
      hideLabel: true, hideValue: true, showDateAxis: true, xScaleMode: "market", rangeLabel: "1D", watermarkLabel: "", interactive: true });
    const cleanup = h.mount();
    const initialization = performance.now() - start;
    const timings: number[] = [];
    for (let i = 0; i < 30; i++) { const tick = performance.now(); h.hover(); timings.push(performance.now() - tick); }
    timings.sort((a, b) => a - b);
    h.leave();
    const repaints: number[] = [];
    for (let i = 0; i < 15; i++) { const tick = performance.now(); h.resize(900, 480); repaints.push(performance.now() - tick); }
    repaints.sort((a, b) => a - b);
    process.stdout.write(JSON.stringify({ repaintMedianMs: repaints[7], measurement: "CPU canvas command generation only", initializationMs: initialization, hoverMedianMs: timings[15], hoverP95Ms: timings[28] }) + "\n");
    expect(h.commands.some(c => c.op === "lineTo")).toBe(true);
    cleanup.forEach(fn => fn());
  });
  it.each(["line", "gradient"] as const)("keeps the 1D %s connected across missing minutes with a flush left edge and right price gutter in live/export", priceStyle => {
    const h = rendererHarness(900, 480, true), bridge = new CoordinateBridge();
    const series = ["13:30", "13:31", "13:33", "13:38", "13:39"].map((t, i) => ({ x: Date.parse(`2026-10-14T${t}Z`), y: 3.1 - i / 20 }));
    renderLineChart({ ...props(h), data: series, priceStyle, rangeLabel: "1D", sessionNow: Date.parse("2026-10-14T13:40Z"),
      yAxisSide: "right", annotationBridge: bridge, showGridLines: false });
    const cleanup = h.mount();
    const check = (width: number) => {
      const strokes = h.commands.filter(c => c.op === "stroke" && c.stroke === "#00cc66" && c.path?.some(p => p.op === "lineTo"));
      expect(strokes).toHaveLength(1);
      const vertices = strokes[0].path!.filter(p => p.op === "moveTo" || p.op === "lineTo");
      const projected = series.map(p => bridge.current!.project({ time: p.x, price: p.y }));
      expect(vertices.map(p => p.args)).toEqual(projected.map(p => [p.x, p.y]));
      expect(projected[0].x).toBe(0);
      expect(bridge.current!.plot).toMatchObject({ x: 0, width: width - 48 });
      if (priceStyle === "gradient") expect(h.commands.filter(c => c.op === "drawImage")).toHaveLength(1);
    };
    check(900);
    h.commands.length = 0; h.paintExport(); check(900);
    h.commands.length = 0; h.resize(360, 240); check(360);
    cleanup.forEach(fn => fn());
  });
  it("compresses and connects sparse premarket prices/fill, darkens completed sessions and shares coordinates with hover, drawings and export", () => {
    for (const width of [240, 900]) {
      const h = rendererHarness(width, 480, true), bridge = new CoordinateBridge();
      const series = ["08:02", "10:16", "13:18", "13:30", "13:31"].map((t, i) => ({ x: Date.parse(`2026-10-14T${t}Z`), y: 8 + i / 10 }));
      const now = Date.parse("2026-10-14T14:00Z"), model = buildSessionModel(series, now)!;
      renderLineChart({ ...props(h), data: series, rangeLabel: "1D", sessionNow: now, annotationBridge: bridge, showGridLines: false, noYAxis: true });
      const cleanup = h.mount(), plotWidth = width - 18;
      const expected = series.map(p => sessionFractionAt(model, p.x) * plotWidth);
      const matchesPre = (path: typeof h.commands[number]["path"]) => path && expected.slice(0, 3).every(x => path.some(c => ["moveTo", "lineTo"].includes(c.op) && Math.abs(Number(c.args[0]) - x) < 0.001));
      expect(h.commands.some(c => c.op === "stroke" && c.stroke === "#00cc66" && matchesPre(c.path))).toBe(true);
      expect(h.commands.filter(c => c.op === "drawImage")).toHaveLength(1);
      expect(h.commands.filter(c => c.op === "arc" && c.args[2] === 1.4)).toHaveLength(0);
      const shadeIndex = h.commands.findIndex(isShade);
      expect(shadeIndex).toBeGreaterThan(h.commands.findIndex(c => c.op === "stroke" && c.stroke === "#00cc66"));
      const shade = h.commands[shadeIndex], stops = gradientOf(shade.fill).stops;
      expect(Number(shade.args[2]) / plotWidth).toBeCloseTo(0.15); // the whole compact premarket, in one rect
      // Stronger black eases to nothing where it meets the live session, so no seam shows at the open.
      expect(stops[0]).toEqual([0, SHADE]);
      expect(stops.at(-1)).toEqual([1, "rgba(0,0,0,0)"]);
      expect(h.commands.some(c => c.op === "fillRect" && c.fill === "rgba(255,255,255,0.022)")).toBe(false);
      for (const [i, p] of series.entries()) {
        const projected = bridge.current!.project({ time: p.x, price: p.y });
        expect(projected.x).toBeCloseTo(expected[i]);
        expect(bridge.current!.unproject(projected).time).toBeCloseTo(p.x, 3);
      }
      h.commands.length = 0; h.hover(80, expected[1]);
      expect(h.commands.some(c => c.op === "fillText" && c.args[0] === String(series[1].y))).toBe(true);
      h.commands.length = 0; h.paintExport();
      expect(h.commands.some(c => c.op === "stroke" && matchesPre(c.path))).toBe(true);
      expect(h.commands.some(isShade)).toBe(true);
      cleanup.forEach(fn => fn());
    }
  });
  it("leaves active premarket unshaded until regular trading opens", () => {
    const h = rendererHarness();
    const series = ["08:02", "10:16", "13:18"].map(t => ({ x: Date.parse(`2026-10-14T${t}Z`), y: 8 }));
    renderLineChart({ ...props(h), data: series, rangeLabel: "1D", sessionNow: Date.parse("2026-10-14T13:20Z") });
    const cleanup = h.mount();
    expect(h.commands.some(isShade)).toBe(false);
    cleanup.forEach(fn => fn());
  });
  it("keeps completed sessions shaded through 20:00 ET and overnight in screen and export", () => {
    const series = ["08:02", "13:30", "19:59", "20:01", "23:59"].map((t, i) => ({ x: Date.parse(`2026-10-14T${t}Z`), y: 8 + i / 10 }));
    for (const phaseTime of ["2026-10-14T23:59:59Z", "2026-10-15T00:00:00Z", "2026-10-15T06:00:00Z"]) {
      const h = rendererHarness(900, 480, true);
      renderLineChart({ ...props(h), data: series, rangeLabel: "1D", sessionNow: Date.parse(phaseTime), noYAxis: true, showGridLines: false });
      const cleanup = h.mount();
      const check = () => {
        expect(h.commands.some(isShade)).toBe(true);
        expect(h.commands.filter(command => command.op === "drawImage")).toHaveLength(1);
      };
      check(); h.commands.length = 0; h.paintExport(); check();
      cleanup.forEach(fn => fn());
    }
  });
  // 04:02 ET → 17:00 ET: sparse premarket, a data gap after the open, and an after-hours tail.
  const sessionSeries = ["08:02", "10:16", "13:18", "13:30", "13:31", "13:32", "13:50", "13:51", "14:30", "19:59", "20:01", "20:08", "20:40"]
    .map((t, i) => ({ x: Date.parse(`2026-10-14T${t}Z`), y: [3.13, 3.13, 3.15, 3.14, 3.1, 3.12, 3.05, 3.07, 3.01, 2.82, 2.83, 2.82, 2.81][i] }));
  it.each([["#C80000", "red"], ["#34d399", "green"]])("paints a %s (%s) day's premarket and regular fill as one tone, whichever session is live", (color) => {
    for (const phaseTime of ["2026-10-14T12:00Z", "2026-10-14T14:00Z", "2026-10-14T21:00Z"]) {
      for (const paint of ["screen", "export"] as const) {
        const h = rendererHarness(900, 480, true);
        renderLineChart({ ...props(h), data: sessionSeries, color, rangeLabel: "1D", sessionNow: Date.parse(phaseTime), noYAxis: true, showGridLines: false });
        const cleanup = h.mount();
        if (paint === "export") { h.commands.length = 0; h.paintExport(); }
        const areas = h.commands.filter(c => c.op === "drawImage");
        const label = `${color} ${phaseTime} ${paint}`;
        // One continuous fade over every filled run.
        expect(areas, label).toHaveLength(1);
        // No per-session transparency: the live-session dimming is the shade overlay alone.
        expect(areas.map(c => c.alpha), label).toEqual([1]);
        expect(areas[0].args[0]).toBeTruthy(); // one locally anchored cached surface
        cleanup.forEach(fn => fn());
      }
    }
  });
  testChartSessionRendering({
    sessionSeries,
  });
});
