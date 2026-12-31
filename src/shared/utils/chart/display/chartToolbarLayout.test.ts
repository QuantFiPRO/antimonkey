import { describe, expect, it } from "vitest";
import { chartToolbarLayout, chartPartVisible, chartRangeHidden, responsiveChartHeader } from "./chartToolbarLayout";

describe("Dashboard toolbar geometry", () => {
  const parts = Object.entries({ settings: 28, volume: 42, studies: 126, extras: 55, "draw-text": 28,
    "draw-line": 28, "draw-shape": 28, "draw-menu": 34, download: 28, "indicators-label": 76, "indicators-icon": 28 })
    .map(([name, width]) => ({ name, width }));
  const ranges = ["1D", "1W", "1M", "3M", "6M", "9M", "1Y", "2Y", "3Y", "5Y", "10Y", "15Y", "MAX"].map(name => ({ name, width: 30 }));
  const measure = (available: number, previous = 0, measuredParts = parts) => responsiveChartHeader({ available, previous, quote: 110, parts: measuredParts, ranges, gap: 12, controlGap: 6 });
  it("enters every consolidation stage at its measured boundary and reverses with clearance", () => {
    const { widths } = measure(1800);
    for (let stage = 0; stage <= 10; stage++) {
      expect(measure(widths[stage]).stage).toBe(stage);
      if (stage < 10) expect(measure(widths[stage] - 0.1).stage).toBe(stage + 1);
      expect(measure(widths[stage] + 4, 10).stage).toBe(stage);
    }
    expect(chartPartVisible("draw-text", 2)).toBe(true);
    expect(chartPartVisible("draw-text", 3)).toBe(false);
    expect(chartPartVisible("volume", 4)).toBe(true);
    expect(chartPartVisible("volume", 5)).toBe(false);
    expect(["15Y", "9M", "2Y", "3Y"].map(range => widths.findIndex((_, stage) => chartRangeHidden(range, stage)))).toEqual([7, 8, 9, 10]);
  });
  it("sweeps desktop/tablet/mobile containers in both directions without hiding primary ranges or persistent controls", () => {
    let previous = 0;
    for (const width of [1800, 1200, 950, 800, 680, 500, 390, 320, 240, 320, 390, 500, 680, 800, 950, 1200, 1800]) {
      const layout = measure(width, previous);
      previous = layout.stage;
      expect(layout.overflow || layout.widths[layout.stage] <= width).toBe(true);
      expect(chartPartVisible("settings", layout.stage)).toBe(true);
      expect(layout.stage < 4 || chartPartVisible(layout.stage < 6 ? "indicators-label" : "indicators-icon", layout.stage)).toBe(true);
      for (const primary of ["1D", "1W", "1M", "3M", "6M", "1Y", "5Y", "MAX"]) expect(chartRangeHidden(primary, layout.stage)).toBe(false);
    }
    expect(previous).toBe(0);
    expect(measure(320).overflow).toBe(true);
    // Public has no drawing tools; the same solver uses the measured inventory.
    expect(measure(800, 0, parts.filter(part => !part.name.startsWith("draw-"))).stage).toBeLessThan(measure(800).stage);
  });
  it("does not oscillate at a threshold or count collapse-dependent widths", () => {
    const edge = measure(1800).widths[0];
    let previous = measure(edge - 0.1).stage;
    for (const width of [edge, edge + 1, edge - 0.1, edge + 3.9]) {
      previous = measure(width, previous).stage;
      expect(previous).toBe(1);
    }
    expect(measure(edge + 4, previous).stage).toBe(0);
    const emptyExtras = parts.map(part => part.name === "extras" ? { ...part, width: 0 } : part);
    expect(measure(1800, 0, emptyExtras).widths[0]).toBe(measure(1800).widths[0] - 55);
  });
  it("centres over the plot on wide panels regardless of asymmetric side groups", () => {
    const geometry = { plotCenter: 812, availableLeft: 140, availableRight: 1210, toolbarWidth: 366 };
    const layout = chartToolbarLayout(geometry);
    expect(layout.mode).toBe("plot");
    expect((geometry.availableLeft + geometry.availableRight) / 2 + layout.offset).toBe(geometry.plotCenter);
    expect(layout.scroll).toBe(false);
  });

  it("keeps available-space centring when absolute centring would hit the ranges", () => {
    expect(chartToolbarLayout({ plotCenter: 512, availableLeft: 136, availableRight: 650, toolbarWidth: 366 }))
      .toEqual({ mode: "available", offset: 0, scroll: false });
  });

  it("accounts for dynamic controls and quote/range widths", () => {
    const geometry = { plotCenter: 612, availableLeft: 140, availableRight: 900, toolbarWidth: 360 };
    expect(chartToolbarLayout(geometry).mode).toBe("plot");
    expect(chartToolbarLayout({ ...geometry, toolbarWidth: 600 }).mode).toBe("available");
    expect(chartToolbarLayout({ ...geometry, availableRight: 770 }).mode).toBe("available");
    expect(chartToolbarLayout({ ...geometry, availableLeft: 500 }).mode).toBe("available");
  });

  it("keeps every control reachable by scrolling when even the available slot is too small", () => {
    expect(chartToolbarLayout({ plotCenter: 300, availableLeft: 160, availableRight: 340, toolbarWidth: 360 }))
      .toEqual({ mode: "available", offset: 0, scroll: true });
  });

  it("resizes without collisions and uses a small entry margin to avoid mode jitter", () => {
    let centered = false;
    for (const width of [1400, 1100, 900, 1000, 1600]) {
      const geometry = { plotCenter: width / 2 + 24, availableLeft: 130, availableRight: width - 340, toolbarWidth: 360 };
      const result = chartToolbarLayout(geometry, centered);
      centered = result.mode === "plot";
      const center = (geometry.availableLeft + geometry.availableRight) / 2 + result.offset;
      expect(center - geometry.toolbarWidth / 2).toBeGreaterThanOrEqual(geometry.availableLeft);
      expect(center + geometry.toolbarWidth / 2).toBeLessThanOrEqual(geometry.availableRight);
    }
    const boundary = { plotCenter: 500, availableLeft: 100, availableRight: 681, toolbarWidth: 360 };
    expect(chartToolbarLayout(boundary, false).mode).toBe("available");
    expect(chartToolbarLayout(boundary, true).mode).toBe("plot");
    expect(chartToolbarLayout({ ...boundary, availableRight: 679.9 }, true).mode).toBe("available");
  });
});
