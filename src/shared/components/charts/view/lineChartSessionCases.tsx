import { expect,it } from "vitest";
import { CoordinateBridge } from "../../../support/editing/annotations/geometry/coordinates";
import { buildSessionModel,sessionFractionAt } from "../../../utils/market/sessions/tradingSessions";
import { createCanvas } from "@napi-rs/canvas";
import { renderLineChart,rendererHarness,props } from "./lineChartRenderHarness";

interface TestChartSessionRenderingOptions {
  sessionSeries: { x: number; y: number; }[];
}

export function testChartSessionRendering({
  sessionSeries,
}: TestChartSessionRenderingOptions) {
  it("draws no dashed rule inside premarket, where only the clock-window widths change", () => {
    const h = rendererHarness(900, 480, true);
    renderLineChart({ ...props(h), data: sessionSeries, rangeLabel: "1D", sessionNow: Date.parse("2026-10-14T14:00Z"), noYAxis: true, showGridLines: false });
    const cleanup = h.mount();
    const model = buildSessionModel(sessionSeries, Date.parse("2026-10-14T14:00Z"))!;
    const rules = h.commands.filter(c => c.op === "stroke" && c.stroke === "rgba(255,255,255,0.10)").map(c => Number(c.path![0].args[0]));
    const boundaries = model.spans.filter((s, i) => i > 0 && s.segment !== model.spans[i - 1].segment && s.start !== Date.parse("2026-10-14T13:30Z")).map(s => s.fractionStart * 882);
    expect(rules.length).toBe(boundaries.length);
    for (const [i, x] of rules.entries()) expect(x).toBeCloseTo(boundaries[i]);
    for (const rule of h.commands.filter(c => c.op === "stroke" && c.stroke === "rgba(255,255,255,0.10)")) {
      expect(rule.path?.map(p => p.args[1])).toEqual([0, 480]);
    }
    cleanup.forEach(fn => fn());
  });
  it.each(["#C80000", "#34d399"].flatMap(color =>
    ["falling", "rising", "wide"].flatMap(movement =>
      Array.from({ length: 21 }, (_, i) => [color, movement, i * 5] as const))))(
    "rasterizes %s %s at %i percent continuously, with identical live/export pixels",
    (color, movement, intensity) => {
      // Skia CPU canvas, entirely offline. These are actual composited pixels,
      // including clipping, session shade and the price stroke, not stop mocks.
      const width = 480, height = 320, canvas = createCanvas(width, height);
      const raster = canvas.getContext("2d");
      const h = rendererHarness(width, height, true, raster as unknown as CanvasRenderingContext2D);
      const times = ["08:02", "10:16", "13:18", "13:30", "13:31", "13:32", "13:33", "13:34", "13:35", "14:30",
        ...Array.from({ length: 10 }, (_, i) => `19:${50 + i}`), "20:01", "20:08"];
      const values = movement === "rising" ? [5, 6, 10, 10, 10, 10, 10, 10, 10, 60, ...Array(10).fill(100), 101, 101]
        : movement === "wide" ? [100, 99, 95, 95, 95, 95, 95, 95, 95, 5, ...Array(10).fill(90), 91, 91]
        : [100, 100, 99, 99, 99, 99, 99, 99, 99, 70, ...Array(10).fill(5), 4, 4];
      const series = times.map((time, i) => ({ x: Date.parse(`2026-10-14T${time}Z`), y: values[i] }));
      const bridge = new CoordinateBridge();
      renderLineChart({ ...props(h), data: series, color, fillIntensity: intensity, annotationBridge: bridge,
        rangeLabel: "1D", sessionNow: Date.parse("2026-10-14T14:00Z"), noYAxis: true,
        showGridLines: false, interactive: false });
      const cleanup = h.mount();
      const live = raster.getImageData(0, 0, width, height).data;
      raster.clearRect(0, 0, width, height);
      h.commands.length = 0; h.paintExport();
      const exported = raster.getImageData(0, 0, width, height).data;
      // The on-screen canvas is transparent over the app's black; export
      // paints an opaque black backdrop. Compare their displayed RGB values.
      const onBlack = (pixels: Uint8ClampedArray) => {
        const rgb = Buffer.alloc(pixels.length / 4 * 3);
        for (let at = 0, to = 0; at < pixels.length; at += 4) {
          for (let channel = 0; channel < 3; channel++) rgb[to++] = Math.round(pixels[at + channel] * pixels[at + 3] / 255);
        }
        return rgb;
      };
      const exportRgb = onBlack(exported), liveRgb = onBlack(live);
      let maxDifference = 0, maxAt = 0;
      for (let at = 0; at < width * (height - 36) * 3; at++) {
        const difference = Math.abs(exportRgb[at] - liveRgb[at]);
        if (difference > maxDifference) { maxDifference = difference; maxAt = at; }
      }
      expect(maxDifference, `pixel ${Math.floor(maxAt / 3) % width},${Math.floor(maxAt / 3 / width)}`).toBeLessThanOrEqual(1);
      const energy = (x: number, y: number) => {
        const at = (Math.floor(y) * width + Math.floor(x)) * 4;
        return Math.round(Math.max(live[at], live[at + 1], live[at + 2]) * live[at + 3] / 255);
      };
      const project = (i: number) => bridge.current!.project({ time: series[i].x, price: series[i].y });
      // Pick a flat/high segment and sweep every interior pixel toward black.
      // No tonal reversals, abrupt bands, or coarse hand-authored stop slopes.
      const high = movement === "rising" ? 10 : 0;
      const highEnd = movement === "rising" ? 19 : 1;
      const x = (project(high).x + project(highEnd).x) / 2;
      const start = Math.ceil(Math.max(project(high).y, project(highEnd).y)) + 4;
      const bottom = height - 36;
      // The fill is ordered-dithered per pixel: judge the perceived tone, one 8x8 tile.
      const tone = (cx: number, y: number) => {
        let sum = 0;
        for (let dy = 0; dy < 8; dy++) for (let dx = -4; dx < 4; dx++) {
          const at = ((Math.floor(y) + dy) * width + Math.floor(cx) + dx) * 4;
          sum += Math.max(live[at], live[at + 1], live[at + 2]) * live[at + 3] / 255;
        }
        return sum / 64;
      };
      const column = Array.from({ length: Math.max(0, bottom - start - 9) }, (_, i) => tone(x, start + i));
      expect(column.length).toBeGreaterThan(20);
      for (let i = 1; i < column.length; i++) {
        expect(column[i] - column[i - 1]).toBeLessThanOrEqual(0.5);
        expect(Math.abs(column[i] - column[i - 1])).toBeLessThanOrEqual(2);
      }
      if (intensity >= 70 && movement !== "rising") expect(column[0]).toBeGreaterThan(20);
      // A rising upper-haze field would light this empty region and recreate
      // the competing tonal regions in a large falling-price chart.
      const low = movement === "rising" ? 0 : 9;
      const emptyX = (project(low).x + project(low + 1).x) / 2;
      expect(energy(emptyX, 5)).toBe(0);
      if (movement !== "wide") {
        const emptyColumn = movement === "rising" ? (project(0).x + project(1).x) / 2
          : (project(10).x + project(19).x) / 2;
        const lowPriceY = project(movement === "rising" ? 0 : 10).y;
        expect(energy(emptyColumn, Math.floor(lowPriceY / 2))).toBe(0);
      }
      // Premarket shade feathers at the 15% open; it must not add a hard seam.
      const open = project(3).x;
      const belowOpen = Math.min(bottom - 4, Math.ceil(Math.max(project(2).y, project(3).y)) + 14);
      expect(Math.abs(energy(open - 2, belowOpen) - energy(open + 2, belowOpen))).toBeLessThanOrEqual(2);
      cleanup.forEach(fn => fn());
    });
  it("joins every session in Gradient, preserves session rules and fills sparse extended prices in screen/export", () => {
    for (const phaseTime of ["2026-10-14T18:00Z", "2026-10-14T21:00Z", "2026-10-15T02:00Z"]) {
      const h = rendererHarness(900, 480, true);
      const series = ["05:00", "05:01", "08:02", "13:18", "13:30", "13:31", "20:01", "20:02", "20:08"].map((t, i) => ({ x: Date.parse(`2026-10-14T${t}Z`), y: 8 + i / 10 }));
      const model = buildSessionModel(series, Date.parse(phaseTime))!;
      const xs = series.map(p => sessionFractionAt(model, p.x) * 882);
      renderLineChart({ ...props(h), data: series, rangeLabel: "1D", sessionNow: Date.parse(phaseTime), noYAxis: true, showGridLines: false });
      const cleanup = h.mount();
      const check = () => {
        const strokes = h.commands.filter(c => c.op === "stroke" && c.stroke === "#00cc66");
        expect(strokes.some(c => c.path?.some((p, i, path) => p.op === "lineTo" && p.args[0] === xs[4] && path[i - 1]?.args[0] === xs[3]))).toBe(true);
        const areas = h.commands.filter(c => c.op === "drawImage");
        expect(areas).toHaveLength(1); // unchanged single painter, now covering every observed segment
        const surface = areas[0].args[0] as ReturnType<typeof createCanvas>;
        const pixels = surface.getContext("2d").getImageData(0, 0, surface.width, surface.height).data;
        let outsideAlpha = 0;
        for (let x = 0; x < surface.width; x++) {
          if (x >= Math.floor(xs[2]) && x <= Math.ceil(xs[5])) continue;
          for (let y = 0; y < surface.height; y++) outsideAlpha += pixels[(y * surface.width + x) * 4 + 3];
        }
        expect(outsideAlpha).toBeGreaterThan(0);
        // Every adjacent pair is joined, including overnight→pre and regular→post.
        for (let i = 1; i < xs.length; i++) {
          expect(strokes.some(c => c.path?.some((p, at, path) => p.op === "lineTo" && p.args[0] === xs[i] && path[at - 1]?.args[0] === xs[i - 1]))).toBe(true);
        }
        const openRule = h.commands.some(c => c.op === "stroke" && c.stroke === "rgba(255,255,255,0.10)" && c.path?.[0].args[0] === xs[4]);
        expect(openRule).toBe(phaseTime !== "2026-10-14T18:00Z");
      };
      check(); h.commands.length = 0; h.paintExport(); check(); cleanup.forEach(fn => fn());
    }
  });
}
