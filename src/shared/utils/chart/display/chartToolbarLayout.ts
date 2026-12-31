export interface ToolbarGeometry {
  plotCenter: number;
  availableLeft: number;
  availableRight: number;
  toolbarWidth: number;
}

/** Stay centred between the quote and ranges unless the entire toolbar fits
 * at the real plot centre. A small entry margin prevents subpixel resize noise. */
export function chartToolbarLayout(geometry: ToolbarGeometry, wasPlotCentered = false) {
  const { plotCenter, availableLeft, availableRight, toolbarWidth } = geometry;
  const availableWidth = Math.max(0, availableRight - availableLeft);
  const clearance = Math.min(plotCenter - toolbarWidth / 2 - availableLeft,
    availableRight - plotCenter - toolbarWidth / 2);
  const plotCentered = toolbarWidth > 0 && clearance >= (wasPlotCentered ? 0 : 2);
  return {
    mode: plotCentered ? "plot" as const : "available" as const,
    offset: plotCentered ? plotCenter - (availableLeft + availableRight) / 2 : 0,
    scroll: toolbarWidth > availableWidth,
  };
}

export const SECONDARY_CHART_RANGES = ["15Y", "9M", "2Y", "3Y"];
export function chartRangeHidden(range: string, stage: number) {
  const index = SECONDARY_CHART_RANGES.indexOf(range);
  return index >= 0 && stage >= 7 + index;
}
export function chartPartVisible(name: string, stage: number) {
  switch (name) {
    case "download": return stage === 0;
    case "draw-line": case "draw-shape": return stage < 2;
    case "draw-text": return stage < 3;
    case "draw-menu": return stage >= 2 && stage < 6;
    case "studies": return stage < 4;
    case "volume": case "extras": return stage < 5;
    case "indicators-label": return stage >= 4 && stage < 6;
    case "indicators-icon": return stage >= 6;
    default: return true;
  }
}

/** All sizes come from the rendered controls, including currently hidden
 * variants. Evaluate the whole ladder once; collapse never changes its input. */
export function responsiveChartHeader({ available, quote, parts, ranges, gap, controlGap, previous = 0 }: {
  available: number; quote: number; parts: Array<{ name: string; width: number }>;
  ranges: Array<{ name: string; width: number }>; gap: number; controlGap: number; previous?: number;
}) {
  const widths = Array.from({ length: 11 }, (_, stage) => {
    // An empty, rendered flex item still owns an inter-item gap.
    const visible = parts.filter(part => chartPartVisible(part.name, stage));
    const controls = visible.reduce((sum, part) => sum + part.width, 0) + Math.max(0, visible.length - 1) * controlGap;
    const timeframes = ranges.filter(range => !chartRangeHidden(range.name, stage)).reduce((sum, range) => sum + range.width, 0);
    return quote + controls + timeframes + gap * 2;
  });
  let stage = widths.findIndex((width, i) => width + (i < previous ? 4 : 0) <= available);
  if (stage < 0) stage = 10;
  return { stage, overflow: widths[stage] > available, widths };
}
