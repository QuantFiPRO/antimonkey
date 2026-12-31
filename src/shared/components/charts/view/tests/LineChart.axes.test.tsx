import { describe, expect, it } from "vitest";
import { props, renderLineChart, rendererHarness } from "../lineChartRenderHarness";

describe("dashboard chart axes", () => {
  const series = ["08:02", "13:30", "19:59", "20:01"].map((time, i) => ({ x: Date.parse(`2026-10-14T${time}Z`), y: 8 + i }));
  it.each(["left", "right"] as const)("connects the %s price divider on resize and keeps time ticks absent", side => {
    const h = rendererHarness(900, 480, true);
    renderLineChart({ ...props(h), data: series, rangeLabel: "1D", sessionNow: Date.parse("2026-10-14T21:00Z"), yAxisSide: side, showGridLines: false });
    const cleanup = h.mount();
    const verify = (width: number, height: number) => {
      const x = side === "left" ? 48 : width - 48;
      const strokes = h.commands.filter(c => c.op === "stroke" && c.stroke === "rgba(255,255,255,0.10)");
      expect(strokes.some(c => JSON.stringify(c.path?.map(p => p.args)) === JSON.stringify([[x, 0], [x, height]]))).toBe(true);
      expect(strokes.filter(c => c.path?.[0].args[0] !== x).every(c => c.path?.[0].args[1] === 0 && c.path?.[1].args[1] === height)).toBe(true);
      expect(h.commands.some(c => c.op === "stroke" && c.stroke === "#1e1e1e")).toBe(false);
    };
    verify(900, 480); h.commands.length = 0; h.resize(600, 320); verify(600, 320);
    cleanup.forEach(fn => fn());
  });
  it("shows the hovered source timestamp in the system timezone", () => {
    const h = rendererHarness(900, 480, true);
    renderLineChart({ ...props(h), data: series, rangeLabel: "1D", sessionNow: Date.parse("2026-10-14T21:00Z"), noYAxis: true });
    const cleanup = h.mount(); h.commands.length = 0; h.hover(80, 0);
    const time = new Date(series[0].x).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
    expect(h.commands.some(c => c.op === "fillText" && String(c.args[0]).startsWith(time + " ·"))).toBe(true);
    cleanup.forEach(fn => fn());
  });
});
