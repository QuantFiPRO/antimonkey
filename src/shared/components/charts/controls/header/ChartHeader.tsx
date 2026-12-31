import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { chartToolbarLayout, responsiveChartHeader, chartPartVisible, chartRangeHidden } from "../../../../utils/chart/display/chartToolbarLayout";
import { ChartHeaderContext } from "./ChartHeaderContext";
import { useMediaQuery } from "../../../../utils/ui/layout/useMediaQuery";

/** Shared measured header for desktop and public Dashboard. Positioning changes
 * only the controls' paint offset; the grid and canvas keep their dimensions. */
export function ChartHeader({ children, plotInsets }: {
  children: ReactNode;
  plotInsets: { left: number; right: number };
}) {
  const mobile = useMediaQuery("(max-width: 760px)");
  const headerRef = useRef<HTMLDivElement>(null);
  const [responsive, setResponsive] = useState({ stage: 0, overflow: false });
  const [corner, setCorner] = useState<HTMLElement | null>(null);
  const [rangeTarget, setRangeTarget] = useState<HTMLDivElement | null>(null);
  const responsiveRef = useRef(responsive);
  useLayoutEffect(() => {
    const header = headerRef.current;
    // Phone ranges live below the plot, and the top row uses the compact
    // Settings / Indicators / Download controls without desktop centring.
    if (mobile && header) {
      header.dataset.toolbarCenter = "available";
      return;
    }
    const controls = header?.querySelector<HTMLElement>(".chart-controls");
    const content = controls?.querySelector<HTMLElement>(".chart-controls-content");
    const quote = header?.querySelector<HTMLElement>(".chart-header-price");
    const ranges = header?.querySelector<HTMLElement>(".chart-range-btns");
    const plot = header?.parentElement?.querySelector<HTMLElement>(".chart-content");
    if (!header || !controls || !content || !quote || !ranges || !plot) return;
    setCorner(header.parentElement);
    const parts = [...content.querySelectorAll<HTMLElement>("[data-chart-size]")];
    const rangeButtons = [...ranges.querySelectorAll<HTMLElement>("[data-chart-range]")];
    let frame: number | null = null;
    let disposed = false;
    let pendingFocus: "download" | "range" | "controls" | null = null;
    const measure = () => {
      frame = null;
      if (disposed) return;
      const slot = controls.getBoundingClientRect();
      const plotRect = plot.getBoundingClientRect();
      const rangeRect = ranges.getBoundingClientRect();
      const quoteRect = quote.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(header).columnGap) || 0;
      const headerStyle = getComputedStyle(header);
      const next = responsiveChartHeader({
        available: header.getBoundingClientRect().width - (parseFloat(headerStyle.paddingLeft) || 0) - (parseFloat(headerStyle.paddingRight) || 0),
        quote: quoteRect.width,
        parts: parts.map(part => ({ name: part.dataset.chartSize!, width: part.getBoundingClientRect().width })),
        ranges: rangeButtons.map(button => ({ name: button.dataset.chartRange!, width: button.getBoundingClientRect().width })),
        gap, controlGap: parseFloat(getComputedStyle(content).columnGap) || 0, previous: responsiveRef.current.stage,
      });
      if (next.stage !== responsiveRef.current.stage || next.overflow !== responsiveRef.current.overflow) {
        const focused = document.activeElement?.closest<HTMLElement>("[data-chart-size], [data-chart-range]");
        if (next.stage === 0 && document.activeElement?.closest(".chart-download-corner")) pendingFocus = "download";
        else if (focused?.dataset.chartSize && !chartPartVisible(focused.dataset.chartSize, next.stage)) {
          pendingFocus = focused.dataset.chartSize === "download" ? "download" : "controls";
        } else if (focused?.dataset.chartRange && chartRangeHidden(focused.dataset.chartRange, next.stage)) pendingFocus = "range";
        responsiveRef.current = { stage: next.stage, overflow: next.overflow };
        setResponsive(responsiveRef.current);
        schedule();
        return;
      }
      // On the compact two-row header, ranges no longer bound the toolbar.
      const sameRow = rangeRect.top < quoteRect.bottom && rangeRect.bottom > quoteRect.top;
      const layout = chartToolbarLayout({
        plotCenter: plotRect.left + plotInsets.left +
          (plotRect.width - plotInsets.left - plotInsets.right) / 2,
        availableLeft: Math.max(slot.left, quoteRect.right + gap),
        availableRight: sameRow ? Math.min(slot.right, rangeRect.left - gap) : slot.right,
        toolbarWidth: content.getBoundingClientRect().width,
      }, header.dataset.toolbarCenter === "plot");
      header.dataset.toolbarCenter = layout.mode;
      if (layout.mode === "plot") controls.scrollLeft = 0;
      header.style.setProperty("--chart-toolbar-offset", `${layout.offset.toFixed(2)}px`);
      controls.dataset.scroll = String(layout.scroll);
      if (pendingFocus) {
        const selector = pendingFocus === "download" ? responsiveRef.current.stage === 0 ? '[data-chart-size="download"] button' : ".chart-download-corner button"
          : pendingFocus === "range" ? '.chart-range-btn[data-hidden="false"]'
          : '[data-hidden="false"] .chart-consolidated-button';
        header.parentElement?.querySelector<HTMLButtonElement>(selector)?.focus();
        pendingFocus = null;
      }
    };
    const schedule = () => { if (frame === null && !disposed) frame = requestAnimationFrame(measure); };
    const observer = new ResizeObserver(schedule);
    for (const element of [header, controls, content, quote, ranges, plot, ...parts, ...rangeButtons]) observer.observe(element);
    document.fonts?.ready.then(schedule);
    measure();
    return () => {
      disposed = true;
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [plotInsets.left, plotInsets.right, mobile]);
  return <ChartHeaderContext.Provider value={{ stage: mobile ? 10 : responsive.stage, corner, mobile, rangeTarget }}>
    <div className="chart-head" data-stage={mobile ? 10 : responsive.stage} data-range-overflow={!mobile && responsive.overflow} ref={headerRef}>{children}</div>
    <div className="chart-mobile-ranges" ref={setRangeTarget} />
  </ChartHeaderContext.Provider>;
}
