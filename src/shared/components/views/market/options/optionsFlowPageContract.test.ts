import { Children, type ReactElement, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OptionsFlowSubtabs } from "./OptionsFlowSubtabs";
import { OptionsFlowSummary } from "./chart/OptionsFlowSummary";
import { historicalAxisLabel } from "./chart/OptionsFlowChart";
import { TradeInspector } from "./OptionsFlow";
import { EMPTY_FLOW_TOTALS } from "../../../../utils/market/options/flow/optionsFlow";
import type { OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";
import source from "./OptionsFlow.tsx?raw";
import chartSource from "./chart/OptionsFlowChart.tsx?raw";
import tradesSource from "./chart/OptionsFlowTrades.tsx?raw";
import navigationSource from "../../../../../desktop/shell/navigation/navigation.ts?raw";
import css from "../../../../styles/market/commercial/options-flow.css?raw";

describe("QFP-style Options Flow composition", () => {
  it("places premium splits inside the segmented rail before the chart and trade grid", () => {
    const order = ["<OptionsFlowSubtabs", "<OptionsFlowChart", "<OptionsFlowTrades"].map((piece) => source.indexOf(piece));
    expect(order.every((index) => index > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(source).not.toContain("<PageToolbar");
    expect(source).not.toContain("<OptionsFlowSummary");
    expect(source).not.toContain("Daily bars sum only captured UAMY prints");
    expect(navigationSource).toContain('id: "options-flow", label: "Options"');
    expect(source).not.toContain("OptionsFlowContracts");
    expect(source).not.toContain("OptionsFlowPrints");
    expect(source).not.toContain("OptionsTapeStream");
    expect(css).toContain(".qflow-table");
    expect(css).not.toContain(".flow-pane"); // Dashboard-only pane was retired; Options uses qflow.
  });

  it("offers only Flow and Historical and moves the active underline on selection", () => {
    const onChange = vi.fn();
    const flowRail = OptionsFlowSubtabs({ value: "flow", onChange, totals: EMPTY_FLOW_TOTALS });
    const nav = Children.toArray(flowRail.props.children)[0] as ReactElement<{ children: ReactElement[] }>;
    const buttons = Children.toArray(nav.props.children) as ReactElement<{ onClick: () => void }>[];
    expect(buttons).toHaveLength(2);
    buttons[1].props.onClick();
    expect(onChange).toHaveBeenCalledWith("historical");
    const flowHtml = renderToStaticMarkup(flowRail);
    const historyHtml = renderToStaticMarkup(createElement(OptionsFlowSubtabs, { value: "historical", onChange, totals: EMPTY_FLOW_TOTALS }));
    expect(flowHtml).toMatch(/class="active" aria-current="page"[^>]*>FLOW/);
    expect(historyHtml).toMatch(/class="active" aria-current="page"[^>]*>HISTORICAL/);
    expect(historyHtml).not.toContain("PREMIUM</button>");
    expect(historyHtml).toContain("qflow-premium-splits");
  });

  it("keeps only directional and call/put premium splits in the rail", () => {
    const html = renderToStaticMarkup(createElement(OptionsFlowSummary, { totals: { ...EMPTY_FLOW_TOTALS, totalPremium: 12_000, callPremium: 8_000, putPremium: 4_000, classifiedPremium: 2_000, bullishPremium: 1_500, bearishPremium: 500, netPremium: 1_000, coverage: 1 / 6, trades: 5, classifiedTrades: 1 } }));
    expect(html).toContain("Bulls");
    expect(html).toContain("Bears");
    expect(html).toContain("Calls");
    expect(html).toContain("Puts");
    expect(html).not.toContain("OBSERVED PREM");
    expect(html).not.toContain("CLASSIFIED NET");
    expect(html).not.toContain("COVERAGE");
    expect(html).not.toContain("Sigma");
  });

  it("keeps the PREM/SIZE control and labels every historical bar by month and day", () => {
    expect(chartSource).toContain('variant === "intraday" && <div className="qflow-chart-mode"');
    expect(chartSource).toContain("PREM</button>");
    expect(chartSource).toContain("SIZE</button>");
    expect(chartSource).toContain("qflow-bar-put");
    expect(chartSource).toContain("qflow-bar-call");
    expect(chartSource).not.toContain("5 MIN · ET");
    expect(chartSource).not.toContain("CAPTURED ${");
    expect(chartSource).toContain('variant === "historical" || index % tickStep');
    expect(["2026-10-07", "2026-10-08", "2026-10-09"].map(historicalAxisLabel)).toEqual(["10/07", "10/08", "10/09"]);
    expect(css).toContain("linear-gradient(to bottom, var(--accent-red), #5a0000)");
    expect(chartSource).toContain("/brand/usac-chart-logo.png");
    expect(chartSource).not.toContain("Hover for a bucket");
    expect(tradesSource).toContain('key: "large", label: "Unusual"');
    expect(tradesSource).not.toContain('key: "unclassified"');
    expect(tradesSource).not.toContain("qflow-result-count");
  });

  it("shows missing snapshot fields as unavailable in trade inspection", () => {
    const print: OptionPrint = {
      time: "2026-10-09T15:00:00Z", contract: "O:UAMY281020C00005000", expiration: "2028-10-20", right: "call", strike: 5,
      price: 1, size: 10, premium: 1000, exchange: null, conditions: null, bid: null, ask: null, bidSize: null, askSize: null,
      mid: null, spread: null, spreadPct: null, quoteAgeMs: null, quoteSource: null, side: "unknown", captureSource: "rest_recovery",
      iv: null, delta: null, gamma: null, openInterest: null, spot: null,
    };
    const html = renderToStaticMarkup(createElement(TradeInspector, { print, onClose: () => {}, onContract: () => {} }));
    expect(html).toMatch(/Open interest<\/dt><dd>Unavailable<\/dd>/);
    expect(html).toMatch(/IV<\/dt><dd>Unavailable<\/dd>/);
    expect(html).toMatch(/Delta<\/dt><dd>Unavailable<\/dd>/);
    expect(html).toMatch(/Matched bid<\/dt><dd>Unavailable<\/dd>/);
  });
});
