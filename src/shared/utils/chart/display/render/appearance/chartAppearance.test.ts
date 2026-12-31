import { afterEach, describe, expect, it, vi } from "vitest";
import { chartPlotPadding, createPriceAreaCache, effectivePriceAxisSide, createPriceFillGradient, drawPriceArea, drawVerticalChartGrid, sessionShadeStops, smootherstep } from "./chartAppearance";

import { createCanvas } from "@napi-rs/canvas";

afterEach(() => vi.unstubAllGlobals());

function context() {
  const gradients: Array<{ addColorStop: ReturnType<typeof vi.fn> }> = [];
  return {
    gradients,
    createLinearGradient: vi.fn(() => {
      const gradient = { addColorStop: vi.fn() };
      gradients.push(gradient);
      return gradient;
    }),
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), stroke: vi.fn(),
    setLineDash: vi.fn(), fillStyle: "", strokeStyle: "", lineWidth: 0,
  };
}

describe("dashboard plot edges and axis placement", () => {
  const dashboard = { hideLabel: true, showDateAxis: true, edgeToEdge: true };

  it("reserves pulse space when the price gutter is on the left", () => {
    const left = chartPlotPadding(dashboard);
    const right = chartPlotPadding({ ...dashboard, yAxisSide: "right" });
    expect(left).toEqual({ top: 0, left: 48, right: 18, bottom: 36 });
    expect(right).toEqual({ top: 0, left: 0, right: 48, bottom: 36 });
    expect(left.right).toBeGreaterThanOrEqual(18);
  });

  it("keeps independent overlay labels clear of the right price axis and shares its gutter with RSI", () => {
    expect(chartPlotPadding({ ...dashboard, yAxisSide: "right", overlayAxisCount: 2, hasLaneAxis: true }).right).toBe(160);
    expect(chartPlotPadding({ ...dashboard, yAxisSide: "right", hasLaneAxis: true }).right).toBe(50);
    expect(chartPlotPadding({ ...dashboard, overlayAxisCount: 1, hasLaneAxis: true }).right).toBe(56);
  });

  it("retains normal chart padding outside the dashboard and releases the gutter without labels", () => {
    expect(chartPlotPadding({ hideLabel: true })).toEqual({ top: 12, left: 48, right: 18, bottom: 30 });
    expect(chartPlotPadding({ ...dashboard, noYAxis: true, yAxisSide: "right" })).toEqual({ top: 0, left: 0, right: 18, bottom: 36 });
  });

  it("draws full-height gridlines at the opening and interior ticks, skipping the closing edge", () => {
    const ctx = context();
    const plot = { x: 48, y: 0, width: 752, height: 364 };
    for (const x of [48, 400, 800]) drawVerticalChartGrid(ctx as unknown as CanvasRenderingContext2D, x, plot);
    expect(ctx.moveTo.mock.calls).toEqual([[48, 0], [400, 0]]);
    expect(ctx.lineTo.mock.calls).toEqual([[48, 364], [400, 364]]);
    expect(ctx.stroke).toHaveBeenCalledTimes(2);
  });
});

describe("price axis beside an overlay scale", () => {
  it("moves the price labels left whenever an overlay owns a right-hand scale", () => {
    expect(effectivePriceAxisSide("right", 0)).toBe("right");
    expect(effectivePriceAxisSide("left", 0)).toBe("left");
    expect(effectivePriceAxisSide("right", 1)).toBe("left");
    expect(effectivePriceAxisSide("left", 2)).toBe("left");
    const pad = chartPlotPadding({ yAxisSide: effectivePriceAxisSide("right", 1), overlayAxisCount: 1 });
    expect(pad).toMatchObject({ left: 48, right: 56 });
  });
});

describe("completed-session shade", () => {
  const alphaOf = (stop: string) => Number(stop.match(/,([\d.]+)\)$/)![1]);

  it("eases a feathered edge in with smootherstep instead of a two-stop linear ramp", () => {
    const stops = sessionShadeStops(0.18, 0.2, false, true);
    expect(stops[0]).toEqual([0, "rgba(0,0,0,0.18)"]);
    expect(stops[stops.length - 1]).toEqual([1, "rgba(0,0,0,0)"]);
    expect(stops.length).toBeGreaterThan(8);
    const edge = stops.filter(([at]) => at >= 0.8);
    for (const [at, color] of edge) expect(alphaOf(color)).toBeCloseTo(0.18 * smootherstep((1 - at) / 0.2), 3);
    // Flat where it meets the full shade and the clear live session: no slope break (Mach band).
    const slopes = edge.slice(1).map(([at, color], i) => (alphaOf(color) - alphaOf(edge[i][1])) / (at - edge[i][0]));
    expect(Math.abs(slopes[0])).toBeLessThan(Math.abs(slopes[Math.floor(slopes.length / 2)]) / 5);
    expect(Math.abs(slopes[slopes.length - 1])).toBeLessThan(Math.abs(slopes[Math.floor(slopes.length / 2)]) / 5);
    expect(stops.map(([at]) => at)).toEqual(stops.map(([at]) => at).sort((a, b) => a - b));
  });

  it("feathers either edge, both, or neither", () => {
    expect(sessionShadeStops(0.18, 0.1, false, false)).toEqual([[0, "rgba(0,0,0,0.18)"], [1, "rgba(0,0,0,0.18)"]]);
    const both = sessionShadeStops(0.18, 0.5, true, true);
    expect(both[0]).toEqual([0, "rgba(0,0,0,0)"]);
    expect(both[both.length - 1]).toEqual([1, "rgba(0,0,0,0)"]);
    expect(both.some(([at, color]) => at === 0.5 && color === "rgba(0,0,0,0.18)")).toBe(true);
    const leading = sessionShadeStops(0.18, 0.25, true, false);
    expect(leading[leading.length - 1]).toEqual([1, "rgba(0,0,0,0.18)"]);
  });
});

describe("price gradients", () => {
  function raster(width = 800, height = 400) {
    vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    return { canvas, ctx, alpha: (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3] };
  }

  it("attributes brightness changes to local curve depth, independent of sparse sampling or overlapping runs", () => {
    const { ctx, alpha } = raster();
    const plot = { x: 0, y: 0, width: 800, height: 400 };
    const draw = (xs: number[], ys: number[], runs?: Array<{ from: number; to: number }>) => {
      ctx.clearRect(0, 0, 800, 400);
      drawPriceArea(ctx, xs.length, i => xs[i], i => ys[i], "#34d399", plot, 70, runs);
      return Buffer.from(ctx.getImageData(0, 0, 800, 400).data);
    };
    const sparse = draw([0, 800], [40, 200]);
    const early = alpha(80, 250), late = alpha(720, 250);
    expect(late).toBeGreaterThan(early * 3);
    expect(Math.abs(alpha(80, 68) - alpha(720, 196))).toBeLessThanOrEqual(1);
    const dense = draw([0, 200, 400, 600, 800], [40, 80, 120, 160, 200]);
    expect(dense.equals(sparse)).toBe(true);
    const sharedVertices = draw([0, 200, 400, 600, 800], [40, 80, 120, 160, 200], [{ from: 0, to: 2 }, { from: 2, to: 4 }]);
    expect(sharedVertices.equals(sparse)).toBe(true);
    process.stdout.write(JSON.stringify({ gradientBrightness: { sameScreenY: { early, late }, cause: "distance below local curve", sparseDensePixelsIdentical: true, sharedVertexPixelsIdentical: true } }) + "\n");
  });

  it.each(["#C80000", "#34d399"])("keeps %s equally bright beneath early $3.15 and late $2.79 prices", color => {
    const { ctx, alpha } = raster();
    const plot = { x: 0, y: 0, width: 800, height: 400 };
    const prices = [3.15, 3.15, 2.79, 2.79];
    const xs = [0, 160, 640, 800], toY = (i: number) => 40 + (3.15 - prices[i]) * 700;
    drawPriceArea(ctx, 4, i => xs[i], toY, color, plot);
    for (const distance of [4, 12, 30, 60, 90]) {
      expect(alpha(80, 40 + distance)).toBeGreaterThan(0);
      expect(Math.abs(alpha(80, 40 + distance) - alpha(720, 292 + distance))).toBeLessThanOrEqual(1);
    }
    // Sweep under a sloping segment at equal local depth: no horizontal bands.
    const samples = Array.from({ length: 400 }, (_, i) => {
      const x = 200 + i, y = 40 + (x + 0.5 - 160) / 480 * 252;
      return alpha(x, Math.round(y + 12));
    });
    expect(Math.max(...samples) - Math.min(...samples)).toBeLessThanOrEqual(2);
    // Pixels are ordered-dithered, so the perceived tone is the 8x8 mean (one
    // full dither tile at any offset). It must fall monotonically and smoothly.
    const tone = (x: number, y: number) => {
      const block = ctx.getImageData(x - 4, y, 8, 8).data;
      let sum = 0;
      for (let at = 3; at < block.length; at += 4) sum += block[at];
      return sum / 64;
    };
    const column = Array.from({ length: 300 }, (_, i) => tone(80, 44 + i));
    for (let i = 1; i < column.length; i++) {
      expect(column[i]).toBeLessThanOrEqual(column[i - 1] + 0.05);
      expect(column[i - 1] - column[i]).toBeLessThanOrEqual(2);
    }
    expect(column.at(-1)).toBe(0);
    expect(alpha(720, 200)).toBe(0);
  });

  it.each(["#C80000", "#34d399"])("dithers %s so its dark tail has no flat 8-bit plateaus", color => {
    const { ctx } = raster();
    const plot = { x: 0, y: 0, width: 800, height: 400 };
    drawPriceArea(ctx, 2, i => i * 800, () => 40, color, plot);
    // Exact approved curve: 0.36 peak, cubic fade over 70% of the pane, 70% intensity.
    const depth = 400 * 0.7;
    const exact = (row: number) => 255 * 0.36 * 0.7 * Math.max(0, 1 - Math.round((row + 0.5 - 40) * 4) / (depth * 4)) ** 3;
    let worst = 0, levels = 0;
    for (let top = 48; top + 8 <= 40 + depth; top += 8) {
      const block = ctx.getImageData(400, top, 8, 8).data;
      let sum = 0, expected = 0;
      for (let at = 3; at < block.length; at += 4) sum += block[at];
      for (let row = top; row < top + 8; row++) expected += exact(row) * 8;
      worst = Math.max(worst, Math.abs(sum - expected) / 64);
      if (expected / 64 < 3) levels++;
    }
    expect(levels).toBeGreaterThan(5); // the near-black tail is actually sampled
    // Rounding to whole levels would leave up to 0.5 of a level of banding error;
    // the dithered field keeps every block's tone on the curve.
    expect(worst).toBeLessThan(0.2);
  });

  it("joins fractional run boundaries without seams and leaves gaps and discrete observations empty", () => {
    const { ctx, alpha } = raster();
    const xs = [0, 120.3, 400, 500, 600, 700], ys = [50, 50, 50, 200, 200, 100];
    drawPriceArea(ctx, xs.length, i => xs[i], i => ys[i], "#C80000", { x: 0, y: 0, width: 800, height: 400 }, 70,
      [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 3, to: 4 }, { from: 5, to: 5 }]);
    expect([118, 119, 120, 121, 122].map(x => alpha(x, 62))).toEqual(Array(5).fill(alpha(110, 62)));
    expect(alpha(450, 250)).toBe(0);
    expect(alpha(700, 150)).toBe(0);
    expect(alpha(550, 212)).toBe(alpha(100, 62));
  });

  it("renders the same pixels with an offscreen canvas or a detached DOM canvas", () => {
    const { ctx } = raster();
    const draw = () => drawPriceArea(ctx, 3, i => i * 400, i => [50, 180, 120][i], "#C80000", { x: 0, y: 0, width: 800, height: 400 });
    draw(); const dom = ctx.getImageData(0, 0, 800, 400).data;
    ctx.clearRect(0, 0, 800, 400);
    vi.stubGlobal("OffscreenCanvas", class { constructor(width: number, height: number) { return createCanvas(width, height); } });
    draw();
    // A plain loop: a deep toEqual over 1.28M bytes took ~4s and timed out under suite load.
    const offscreen = ctx.getImageData(0, 0, 800, 400).data;
    let mismatches = offscreen.length === dom.length ? 0 : 1;
    for (let at = 0; at < dom.length; at++) if (offscreen[at] !== dom[at]) mismatches++;
    expect(mismatches).toBe(0);
  });

  it("reuses geometry on hover and invalidates data, size, intensity and output resolution with a bounded cache", () => {
    const { ctx } = raster();
    const cache = createPriceAreaCache(), toX = vi.fn((i: number) => i * 800), toY = vi.fn(() => 50);
    const plot = { x: 0, y: 0, width: 800, height: 400 };
    const draw = (key = "data-1", intensity = 70, width = 800) => drawPriceArea(ctx, 2, toX, toY, "#C80000", { ...plot, width }, intensity, undefined, cache, key);
    draw();
    const calls = toY.mock.calls.length;
    for (let i = 0; i < 10; i++) draw();
    expect(toY).toHaveBeenCalledTimes(calls);
    draw("data-2"); draw("data-2", 80); draw("data-2", 80, 700);
    expect(toY.mock.calls.length).toBe(calls * 4);
    ctx.setTransform(2, 0, 0, 2, 0, 0); draw("data-2", 80, 700);
    expect(toY.mock.calls.length).toBe(calls * 5);
    expect(cache.size).toBe(2);
  });

  it.each(["#00A86B", "#C80000"])("fades %s through multiple tones to complete transparency", color => {
    const ctx = context();
    createPriceFillGradient(ctx as unknown as CanvasRenderingContext2D, color, 40, 400, 70);
    const stops = ctx.gradients[0].addColorStop.mock.calls;
    expect(stops).toHaveLength(33);
    expect(new Set(stops.map(([, rgba]) => rgba.split(", ").slice(0, 3).join(", "))).size).toBeGreaterThan(3);
    const alphas = stops.map(([, rgba]) => Number(rgba.match(/, ([\d.]+)\)$/)![1]));
    expect(alphas[0]).toBeCloseTo(0.252);
    expect(alphas.at(-1)).toBe(0);
    expect(alphas).toEqual([...alphas].sort((a, b) => b - a));
  });

  it("caps fill strength without changing colour", () => {
    const ctx = context();
    for (const intensity of [100, 200]) {
      createPriceFillGradient(ctx as unknown as CanvasRenderingContext2D, "#C80000", 0, 400, intensity);
    }
    expect(ctx.gradients[0].addColorStop.mock.calls).toEqual(ctx.gradients[1].addColorStop.mock.calls);
  });

  it("does no fill work when the user selects zero intensity or has only one observation", () => {
    const ctx = context();
    const plot = { x: 0, y: 0, width: 100, height: 100 };
    drawPriceArea(ctx as unknown as CanvasRenderingContext2D, 2, index => index * 100, () => 50, "#00A86B", plot, 0);
    drawPriceArea(ctx as unknown as CanvasRenderingContext2D, 1, () => 0, () => 50, "#00A86B", plot);
    expect(ctx.fill).not.toHaveBeenCalled();
    expect(ctx.createLinearGradient).not.toHaveBeenCalled();
  });
});
