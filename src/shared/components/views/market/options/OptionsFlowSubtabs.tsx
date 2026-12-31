import type { FlowTotals } from "../../../../utils/market/options/flow/optionsFlow";
import { OptionsFlowSummary } from "./chart/OptionsFlowSummary";

export type OptionsFlowSubtab = "flow" | "historical";

/** Antimonkey's two-tab adaptation of QuantFiPRO's StockSubtabRail. */
export function OptionsFlowSubtabs({ value, onChange, totals, loading = false }: { value: OptionsFlowSubtab; onChange: (value: OptionsFlowSubtab) => void; totals: FlowTotals; loading?: boolean }) {
  return <div className="qflow-rail">
    <nav className="qflow-rail-nav" aria-label="Options Flow subtabs">
      <button type="button" className={value === "flow" ? "active" : ""} aria-current={value === "flow" ? "page" : undefined} onClick={() => onChange("flow")}>FLOW</button>
      <button type="button" className={value === "historical" ? "active" : ""} aria-current={value === "historical" ? "page" : undefined} onClick={() => onChange("historical")}>HISTORICAL</button>
    </nav>
    <OptionsFlowSummary totals={totals} loading={loading} />
  </div>;
}
