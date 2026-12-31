import type { FlowTotals } from "../../../../../utils/market/options/flow/optionsFlow";
import { formatUsd } from "../../../../../utils/market/options/adapters/optionsFlowView";

function Split({ left, right, leftLabel, rightLabel, kind }: { left: number; right: number; leftLabel: string; rightLabel: string; kind: string }) {
  const share = left + right > 0 ? left / (left + right) : 0.5;
  return <div className={`qflow-split ${kind}`}>
    <span><b>{leftLabel}</b> {formatUsd(left)}</span>
    <span className="qflow-split-track" aria-label={`${leftLabel} ${Math.round(share * 100)} percent, ${rightLabel} ${Math.round((1 - share) * 100)} percent`}>
      <i style={{ width: `${share * 100}%` }} /><i style={{ width: `${(1 - share) * 100}%` }} />
    </span>
    <span><b>{rightLabel}</b> {formatUsd(right)}</span>
  </div>;
}

/** The two compact premium splits that sit at the end of the stock subtab rail. */
export function OptionsFlowSummary({ totals, loading = false }: { totals: FlowTotals; loading?: boolean }) {
  if (loading) return <div className="qflow-premium-splits loading" role="status" aria-label="Loading premium splits" />;
  return <div className="qflow-premium-splits" aria-label="Captured premium splits">
    <Split left={totals.bullishPremium} right={totals.bearishPremium} leftLabel="Bulls" rightLabel="Bears" kind="direction" />
    <Split left={totals.callPremium} right={totals.putPremium} leftLabel="Calls" rightLabel="Puts" kind="contracts" />
  </div>;
}
