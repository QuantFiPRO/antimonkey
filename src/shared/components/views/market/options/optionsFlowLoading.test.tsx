import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OptionsFlowChart } from "./chart/OptionsFlowChart";
import { OptionsFlowTrades } from "./chart/OptionsFlowTrades";

// Share the Node renderer's hook dispatcher; canvas drawing is client-only.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
vi.mock("thinking-orbs", async (importOriginal) => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...await importOriginal<typeof import("thinking-orbs")>(), ThinkingOrb: () => react.createElement("canvas") };
});

const tradesProps = {
  prints: [], bucketStart: null, bucketMs: 300_000, contract: null,
  onClearBucket: () => {}, onContractChange: () => {}, onTradeSelect: () => {}, selectedPrintKey: null,
};

describe("Options Flow region loading", () => {
  it.each(["intraday", "historical"] as const)("shows a thinking orb before %s chart data settles", (variant) => {
    const html = renderToStaticMarkup(<OptionsFlowChart buckets={[]} variant={variant} selectedKey={null} onSelect={() => {}} loading />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-loading-orb="solving"');
    expect(html).toContain("Loading captured flow");
    expect(html).not.toContain("No captured prints");
  });

  it("shows a separate thinking orb while the selected session's trades load", () => {
    const html = renderToStaticMarkup(<OptionsFlowTrades {...tradesProps} loading historical />);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-loading-orb="solving"');
    expect(html).toContain("Loading captured trades");
    expect(html).not.toContain("No captured trades");
    expect(html).not.toContain('class="qflow-table"');
  });

  it("shows empty results only once each region has settled", () => {
    const chart = renderToStaticMarkup(<OptionsFlowChart buckets={[]} variant="historical" selectedKey={null} onSelect={() => {}} />);
    const trades = renderToStaticMarkup(<OptionsFlowTrades {...tradesProps} historical />);
    expect(chart).toContain("No captured prints in this view.");
    expect(trades).toContain("No captured trades match this view.");
    expect(chart + trades).not.toContain("data-loading-orb");
  });
});
