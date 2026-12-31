import { describe, expect, it, vi } from "vitest";
import { renderChartImage, chartImagePolicy, loadChartImagePrefs, type ChartImageOptions } from "../../../../utils/chart/export/chartImageExport";
import preview from "../../export/ImageExportPreview.tsx?raw";
import { renderLineChart, rendererHarness } from "../lineChartRenderHarness";

describe("shared export compositor", () => {
  const defaults: ChartImageOptions = { title: "ANTIMONKEY", background: "#080808", logo: false, date: false, watermark: true, grid: true,
    dateAxis: true, priceAxis: true, ticker: true, spot: true, change: true };
  it.each(Array.from({ length: 8 }, (_, mask) => mask))("independently shows quote fields without leaving gaps (combination %i)", mask => {
    const h = rendererHarness();
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => h.ctx }) });
    const fields = { ticker: !!(mask & 1), spot: !!(mask & 2), change: !!(mask & 4) };
    renderChartImage({ cssWidth: 900, cssHeight: 480, paint() {} }, { ticker: "UAMY", price: "$8.00", changePercent: 1 },
      { ...defaults, ...fields }, 4000, null);
    const text = h.commands.filter(c => c.op === "fillText");
    for (const [label, visible] of [["UAMY", fields.ticker], ["$8.00", fields.spot], ["+1.00%", fields.change]] as const) {
      expect(text.some(c => c.args[0] === label)).toBe(visible);
    }
    const first = text.find(c => ["UAMY", "$8.00", "+1.00%"].includes(String(c.args[0])));
    if (first) expect(first.args[1]).toBe(fields.ticker || fields.spot ? 16 : 38);
  });

  it.each(["left", "right"] as const)("toggles both export axes independently on the %s without changing the live chart", yAxisSide => {
    const h = rendererHarness(900, 480, true);
    const data = ["2026-10-09", "2026-10-12", "2026-10-14"].map((date, i) => ({ x: Date.parse(`${date}T13:30Z`), y: 8 + i }));
    renderLineChart({ data, color: "#00cc66", label: "UAMY", formatValue: v => `$${v}`, formatAxisValue: v => `$${v}`,
      canvasRef: { current: h.canvas }, hideLabel: true, hideValue: true, showDateAxis: true, yAxisSide,
      edgeToEdge: true, rangeLabel: "1W", watermarkLabel: "", showGridLines: true });
    const cleanup = h.mount();
    const liveLabels = h.commands.filter(c => c.op === "fillText").map(c => c.args);
    for (const dateAxis of [false, true]) for (const priceAxis of [false, true]) {
      h.commands.length = 0;
      h.paintExport(h.ctx, 900, 480, { grid: true, watermark: false, dateAxis, priceAxis });
      const text = h.commands.filter(c => c.op === "fillText");
      const prices = text.filter(c => String(c.args[0]).startsWith("$"));
      expect(prices.length > 0).toBe(priceAxis);
      expect(text.some(c => !String(c.args[0]).startsWith("$"))).toBe(dateAxis);
      if (priceAxis) expect(prices.every(c => yAxisSide === "right" ? Number(c.args[1]) > 800 : Number(c.args[1]) < 60)).toBe(true);
      expect(h.commands.some(c => c.op === "stroke" && c.stroke === "rgba(255, 255, 255, 0.055)")).toBe(true);
    }
    h.commands.length = 0;
    h.resize(900, 480);
    expect(h.commands.filter(c => c.op === "fillText").map(c => c.args)).toEqual(liveLabels);
    cleanup.forEach(fn => fn());
  });
  it("enforces public title policy against stored and directly supplied customization", () => {
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ title: "Montana Magnet", background: "#fff", logo: false, date: false }) });
    expect(loadChartImagePrefs("public").title).toBe("ANTIMONKEY");
    expect(chartImagePolicy({ ...defaults, title: "Custom" }, "public")).toMatchObject({ title: "ANTIMONKEY", grid: true });
    expect(preview).toContain('chart.edition !== "public"');
  });
  it("scales the authentic artwork, regular brand font and usable-width divider into a 4K canvas", () => {
    const h = rendererHarness();
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => h.ctx }) });
    const brand = {} as CanvasImageSource;
    const paint = vi.fn();
    const canvas = renderChartImage({ cssWidth: 900, cssHeight: 480, paint }, { ticker: "UAMY", price: "$8.00", changePercent: 1 }, { ...defaults, title: "Montana Magnet" }, 4000, null, brand, "public")!;
    expect(canvas.width).toBe(4000); expect(canvas.height).toBe(Math.round(526 * 4000 / 900));
    expect(h.commands.some(c => c.op === "drawImage" && c.args[0] === brand)).toBe(true);
    expect(h.commands.filter(c => c.op === "fillText" && ["ANTI", "MONKEY"].includes(String(c.args[0]))).every(c => c.font === "400 16px 'Black Ops One'")).toBe(true);
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "Montana Magnet")).toBe(false);
    expect(h.commands.some(c => c.op === "moveTo" && c.args[0] === 16 && c.args[1] === 45.5)).toBe(true);
    expect(h.commands.some(c => c.op === "lineTo" && c.args[0] === 884 && c.args[1] === 45.5)).toBe(true);
    expect(paint).toHaveBeenCalledOnce();
  });
});
