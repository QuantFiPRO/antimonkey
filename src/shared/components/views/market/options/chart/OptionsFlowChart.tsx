import { useMemo, useState } from "react";
import type { StockFlowChartBucket } from "../../../../../utils/market/options/adapters/optionsFlowStockAdapter";
import { etBucketLabel, etDayLabel } from "../../../../../utils/market/options/optionsContract";
import { formatUsd, niceCeiling } from "../../../../../utils/market/options/adapters/optionsFlowView";
import { LoadingOrb, PAGE_ORB_SIZE } from "../../../../shell/loading/orb/LoadingOrb";

export interface OptionsFlowChartProps {
  buckets: StockFlowChartBucket[];
  variant: "intraday" | "historical";
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  loading?: boolean;
}

const compact = (value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)}M` : value >= 1_000 ? `${(value / 1_000).toFixed(0)}K` : String(Math.round(value));
export const historicalAxisLabel = (key: string) => key.slice(5).replace("-", "/");

/** QFP's stacked put-then-call premium bars, sized for the desktop panel. */
export function OptionsFlowChart({ buckets, variant, selectedKey, onSelect, loading = false }: OptionsFlowChartProps) {
  const [metric, setMetric] = useState<"premium" | "size">("premium");
  const [hovered, setHovered] = useState<string | null>(null);
  const showingSize = variant === "intraday" && metric === "size";
  const totals = useMemo(() => buckets.reduce((sum, bucket) => ({
    callPremium: sum.callPremium + bucket.callPremium,
    putPremium: sum.putPremium + bucket.putPremium,
    callSize: sum.callSize + bucket.callSize,
    putSize: sum.putSize + bucket.putSize,
  }), { callPremium: 0, putPremium: 0, callSize: 0, putSize: 0 }), [buckets]);
  const scale = niceCeiling(Math.max(1, ...buckets.map((bucket) => showingSize
    ? bucket.callSize + bucket.putSize
    : bucket.callPremium + bucket.putPremium)));
  const hasPrints = buckets.some((bucket) => bucket.prints > 0);
  const active = buckets.find((bucket) => bucket.key === hovered);
  const tickStep = Math.max(1, Math.ceil(buckets.length / 7));

  return <section className="qflow-chart" aria-busy={loading} aria-label={variant === "intraday" ? "Intraday captured options flow" : "Historical captured options flow"}>
    <div className="qflow-chart-head">
      {variant === "intraday" && <div className="qflow-chart-mode" role="group" aria-label="Chart metric">
        <button type="button" aria-pressed={metric === "premium"} onClick={() => setMetric("premium")}>PREM</button>
        <button type="button" aria-pressed={metric === "size"} onClick={() => setMetric("size")}>SIZE</button>
      </div>}
      <div className="qflow-chart-legends">
        <span className="qflow-legend"><i className="put" />Put: <strong>{showingSize ? totals.putSize.toLocaleString() : formatUsd(totals.putPremium)}</strong><small>{showingSize ? " contracts" : " prem"}</small></span>
        <span className="qflow-legend"><i className="call" />Call: <strong>{showingSize ? totals.callSize.toLocaleString() : formatUsd(totals.callPremium)}</strong><small>{showingSize ? " contracts" : " prem"}</small></span>
      </div>
    </div>
    {loading ? <div className="qflow-chart-state"><LoadingOrb label="Loading captured flow" size={PAGE_ORB_SIZE} interactive /></div> : !hasPrints ? <div className="qflow-chart-state">No captured prints in this view.</div> : <>
      <div className="qflow-plot">
        <div className="qflow-y-axis" aria-hidden="true"><span>{compact(scale)}</span><span>{compact(scale / 2)}</span><span>0</span></div>
        <div className="qflow-plot-area">
          <img className="qflow-chart-watermark" src="/brand/usac-chart-logo.png" alt="" aria-hidden="true" />
          <div className={`qflow-bars${variant === "historical" ? " historical" : ""}`}>
            {buckets.map((bucket) => {
              const put = showingSize ? bucket.putSize : bucket.putPremium;
              const call = showingSize ? bucket.callSize : bucket.callPremium;
              const selected = selectedKey === bucket.key;
              return <button
                type="button"
                key={bucket.key}
                className={`qflow-bar-slot${selected ? " selected" : ""}${selectedKey && !selected ? " dimmed" : ""}`}
                aria-label={`${variant === "intraday" ? etBucketLabel(Number(bucket.key), 300_000) : etDayLabel(`${bucket.key}T12:00:00Z`)}: ${formatUsd(bucket.callPremium)} calls, ${formatUsd(bucket.putPremium)} puts, ${bucket.prints} captured prints`}
                aria-pressed={selected}
                onMouseEnter={() => setHovered(bucket.key)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(bucket.key)}
                onBlur={() => setHovered(null)}
                onClick={() => onSelect(selected ? null : bucket.key)}
              >
                <span className="qflow-bar-stack" style={{ height: `${Math.max(0, ((put + call) / scale) * 100)}%` }}>
                  {call > 0 && <span className="qflow-bar-call" style={{ flexGrow: call }} />}
                  {put > 0 && <span className="qflow-bar-put" style={{ flexGrow: put }} />}
                </span>
              </button>;
            })}
          </div>
          {active && <div className="qflow-chart-readout" aria-live="polite">
            <strong>{variant === "intraday" ? etBucketLabel(Number(active.key), 300_000) : etDayLabel(`${active.key}T12:00:00Z`)}</strong>
            <span>Calls {formatUsd(active.callPremium)}</span><span>Puts {formatUsd(active.putPremium)}</span><span>{active.prints.toLocaleString()} prints</span>
          </div>}
        </div>
      </div>
      <div className="qflow-x-axis" aria-hidden="true">
        {buckets.map((bucket, index) => variant === "historical" || index % tickStep === 0 || index === buckets.length - 1
          ? <span key={bucket.key} style={{ left: `${((index + 0.5) / buckets.length) * 100}%` }}>{variant === "intraday" ? etBucketLabel(Number(bucket.key), 300_000) : historicalAxisLabel(bucket.key)}</span>
          : null)}
      </div>
    </>}
  </section>;
}
