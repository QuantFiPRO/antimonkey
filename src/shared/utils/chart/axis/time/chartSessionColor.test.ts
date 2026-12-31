import { afterEach, describe, expect, it, vi } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { afterHoursRegion, paintSessionColors } from "./chartSessionColor";
import { createPriceAreaCache, drawPriceArea } from "../../display/render/appearance/chartAppearance";
import { MARKET_DOWN, MARKET_UP } from "../../../../support/theme/market/marketColors";
import { sessionSchedule } from "../../../market/sessions/tradingSessions";

afterEach(() => vi.unstubAllGlobals());
describe("independent after-hours color with unchanged gradient geometry", () => {
  it.each(["2026-10-26", "2026-11-27", "2026-11-04"])("uses the actual %s close boundary, including early close and DST", date => {
    const { close, post } = sessionSchedule(date), ref = { price: 2.85, time: close };
    for (const [price, color] of [[2.91, MARKET_UP], [2.8, MARKET_DOWN], [2.85, MARKET_UP]] as const) {
      const points = [{ x: close - 60_000, y: 2.85 }, { x: post - 60_000, y: price }, { x: post + 60_000, y: 99 }];
      expect(afterHoursRegion(points, ref, post + 120_000)).toEqual({ from: close, to: post, color });
      expect(afterHoursRegion(points, ref, close - 1)).toBeNull();
      expect(afterHoursRegion(points, null, post)).toBeNull();
    }
  });
  it.each([1, 2, 4])("recolors with identical alpha at DPR %i, including the fractional session boundary", dpr => {
    vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
    const canvas = createCanvas(400 * dpr, 200 * dpr), ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
    ctx.scale(dpr, dpr);
    const plot = { x: 0, y: 0, width: 400, height: 200 }, cache = createPriceAreaCache();
    const paint = (color: string) => drawPriceArea(ctx, 3, i => [0, 127.3, 400][i], i => [25, 65, 45][i], color, plot, 70, undefined, cache, "same-geometry");
    paint(MARKET_DOWN);
    const original = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    ctx.clearRect(0, 0, 400, 200);
    paintSessionColors(ctx, MARKET_DOWN, { from: 0, to: 1, color: MARKET_UP }, time => time === 0 ? 127.3 : 400, plot, paint);
    const recolored = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let alphaDifferences = 0;
    for (let i = 3; i < original.length; i += 4) if (original[i] !== recolored[i]) alphaDifferences++;
    expect(alphaDifferences).toBe(0);
    const left = ctx.getImageData(60 * dpr, 75 * dpr, 1, 1).data;
    const right = ctx.getImageData(300 * dpr, 75 * dpr, 1, 1).data;
    expect(left[0]).toBeGreaterThan(left[1]);
    expect(right[1]).toBeGreaterThan(right[0]);
    expect(cache.size).toBe(2);
  });
});
