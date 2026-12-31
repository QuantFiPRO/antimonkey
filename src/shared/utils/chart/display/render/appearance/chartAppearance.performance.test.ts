import { afterEach, expect, it, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { createPriceAreaCache, createPriceFillGradient, drawPriceArea } from "./chartAppearance";
import { testTimeout } from "../../../../../support/lib/testTimeout";

afterEach(() => vi.unstubAllGlobals());

it("benchmarks legacy fill, cold local texture, and cached hover on native CPU canvases", () => {
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
  for (const scale of [1, 4]) {
    const canvas = createCanvas(960 * scale, 480 * scale), ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    ctx.scale(scale, scale);
    const timings = (paint: () => void, count = 30) => {
      const times = Array.from({ length: count }, () => {
        const start = performance.now(); paint();
        // Flush native deferred drawing equally in all three measurements.
        ctx.getImageData(500 * scale, 220 * scale, 1, 1);
        return performance.now() - start;
      }).sort((a, b) => a - b);
      return { medianMs: times[Math.floor(count / 2)], p95Ms: times[Math.floor(count * 0.95)] };
    };
    const count = 960, plot = { x: 0, y: 20, width: 940, height: 400 };
    const toX = (i: number) => i / (count - 1) * plot.width;
    let projections = 0;
    const toY = (i: number) => { projections++; return 40 + i / (count - 1) * 250 + Math.sin(i / 20) * 5; };
    // The previous rendering model, retained only for a bounded comparison.
    const legacy = () => {
      ctx.clearRect(0, 0, 960, 480);
      let crest = 420;
      for (let i = 0; i < count; i++) crest = Math.min(crest, toY(i));
      ctx.save(); ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.width, plot.height); ctx.clip();
      ctx.beginPath(); ctx.moveTo(toX(0), toY(0));
      for (let i = 1; i < count; i++) ctx.lineTo(toX(i), toY(i));
      ctx.lineTo(toX(count - 1), 420); ctx.lineTo(toX(0), 420); ctx.closePath();
      ctx.fillStyle = createPriceFillGradient(ctx, "#C80000", crest, 420, 70); ctx.fill(); ctx.restore();
    };
    const cache = createPriceAreaCache();
    const paint = (cached = cache) => { ctx.clearRect(0, 0, 960, 480); drawPriceArea(ctx, count, toX, toY, "#C80000", plot, 70, undefined, cached, "fixed"); };
    legacy(); paint();
    const before = timings(legacy), cold = timings(() => paint(createPriceAreaCache()), 10);
    projections = 0;
    const hover = timings(() => paint());
    expect(projections).toBe(0);
    process.stdout.write(JSON.stringify({ measurement: "Skia CPU area rendering, 960 observations; no browser/GPU", scale,
      legacy: before, localCold: cold, cachedHover: hover, includes: "one-pixel readback to flush drawing" }) + "\n");
  }
}, testTimeout(30_000));
