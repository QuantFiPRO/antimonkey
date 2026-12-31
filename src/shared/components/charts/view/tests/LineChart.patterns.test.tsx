import { describe, expect, it } from "vitest";
import { CoordinateBridge } from "../../../../support/editing/annotations/geometry/coordinates";
import { renderLineChart, rendererHarness, data, props } from "../lineChartRenderHarness";

describe("price-pattern ribbons", () => {
  it.each([false, true])("projects ribbon bounds onto the price axis in live and export (log=%s)", logScale => {
    const h = rendererHarness(900, 480, true), bridge = new CoordinateBridge();
    const lower = data.map(p => ({ x: p.x, y: 6 }));
    renderLineChart({ ...props(h), data: data.map(p => ({ ...p, y: 8 })), logScale,
      yDomain: [4, 12], annotationBridge: bridge, overlays: [{ data: lower, color: "#00e5ff",
        label: "Pattern geometry", formatValue: String, sameScale: true, hideTooltip: true,
        band: { upper: lower.map(() => 10), color: "#00bcd426" } }] });
    const cleanup = h.mount();
    const check = () => {
      const fill = h.commands.find(c => c.op === "fill" && c.fill === "#00bcd426");
      expect(fill).toBeDefined();
      const path = fill!.path!.filter(c => c.op === "moveTo" || c.op === "lineTo");
      expect(path).toHaveLength(lower.length * 2);
      const yBottom = bridge.current!.project({ time: data[0].x, price: 6 }).y;
      const yTop = bridge.current!.project({ time: data[0].x, price: 10 }).y;
      expect(Number(path[0].args[1])).toBeCloseTo(yBottom);
      expect(Number(path[path.length - 1].args[1])).toBeCloseTo(yTop);
    };
    check();
    h.commands.length = 0; h.paintExport(); check();
    h.commands.length = 0; h.hover();
    expect(h.commands.some(c => c.op === "fillText" && c.args[0] === "Pattern geometry")).toBe(false);
    cleanup.forEach(fn => fn());
  });
});
