import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from "react";
import { fetchUamyFinancials } from "../../../../../desktop/api/markets/market/financials";
import { pocketBaseUrl } from "../../../../../desktop/api/integrations";
import {
  INCOME_METRICS,
  comparisonValue,
  financialChange,
  formatFinancialChange,
  formatFinancialCompact,
  formatFinancialValue,
  type ChangeMode,
  type FinancialData,
  type FinancialHistory,
  type FinancialMode,
  type FinancialPeriod,
  type IncomeMetricKey,
} from "../../../../utils/market/financials/financials";
import { buildFinancialForwardSeries, forwardPointsForMode } from "../../../../utils/market/financials/presentation/financialForward";
import { financialProvenance, financialReportDate, latestFinancialReport, toggleFinancialChange } from "../../../../utils/market/financials/presentation/financialPresentation";
import { PageLoader } from "../../../shell/loading/orb/LoadingOrb";
import { FinancialBookLoadBoundary } from "../../../../../financial-book/presentation/surfaces/FinancialBookLoadBoundary";
import { AmTooltip } from "../../../ui";
import "../../../../styles/market/financials/financials.css";
import "../../../../styles/market/financials/financial-book.css";

const FinancialBookDesktop = lazy(() => import("../../../../../financial-book/presentation/surfaces/FinancialBookDesktop"));

export function FinancialPeriodControl({ history, mode, setMode }: {
  history: FinancialHistory;
  mode: FinancialMode;
  setMode: (mode: FinancialMode) => void;
}) {
  return <div className="financials-control" role="group" aria-label="Financial reporting period">
    {(["quarterly", "annual"] as const).map((option) => <button key={option} type="button"
      className={mode === option ? "active" : ""} aria-pressed={mode === option}
      disabled={history[option].length === 0} onClick={() => setMode(option)}>{option === "quarterly" ? "Quarterly" : "Annual"}</button>)}
  </div>;
}

export function FinancialChangeControl({ changeMode, setChangeMode }: {
  changeMode: ChangeMode;
  setChangeMode: (mode: ChangeMode) => void;
}) {
  return <div className="financials-control" role="group" aria-label="Year over year change">
    {(["delta", "percent"] as const).map((option) => <button key={option} type="button"
      className={changeMode === option ? "active" : ""} aria-pressed={changeMode === option}
      title={`Show ${option === "delta" ? "change" : "percentage change"} against the same quarter or fiscal year; YTD compares matching quarters`}
      onClick={() => setChangeMode(toggleFinancialChange(changeMode, option))}>{option === "delta" ? "Δ YoY" : "% YoY"}</button>)}
  </div>;
}

function FinancialChart({ periods, history, data, mode, setMode, metricKey }: {
  periods: FinancialPeriod[];
  history: FinancialHistory;
  data: FinancialData;
  mode: FinancialMode;
  setMode: (mode: FinancialMode) => void;
  metricKey: IncomeMetricKey;
}) {
  const metric = INCOME_METRICS.find((candidate) => candidate.key === metricKey)!;
  const chronological = [...periods].reverse();
  const currency = chronological[0]?.currency ?? "USD";
  const mixedCurrency = metric.unit !== "shares" && chronological.some((period) => period.currency !== currency);
  const forward = useMemo(() => buildFinancialForwardSeries(metricKey, history, data.estimates), [metricKey, history, data.estimates]);
  const future = forwardPointsForMode(forward, mode);
  const bars = [
    ...chronological.map((period) => ({
      key: period.key, label: period.label, value: period.values[metricKey],
      full: mode === "annual" && forward.currentYearCap?.key === period.key ? forward.currentYearCap.full : null,
      tier: "actual" as const, period,
    })),
    ...future.map((point) => ({ ...point, full: null, period: null })),
  ];
  const values = bars.flatMap((bar) => [bar.value, bar.full]).filter((value): value is number => value !== null);
  const largest = Math.max(0, ...values);
  const smallest = Math.min(0, ...values);
  const domainHigh = largest > 0 ? largest * 1.1 : smallest === 0 ? 1 : 0;
  const domainLow = smallest < 0 ? smallest * 1.1 : 0;
  const y = (value: number) => ((domainHigh - value) / (domainHigh - domainLow)) * 100;
  const zeroY = y(0);
  const ticks = Array.from({ length: 5 }, (_, index) => domainHigh - (domainHigh - domainLow) * index / 4);
  const unit = metric.unit === "shares" ? "shares" : metric.unit === "eps" ? `${currency}/share` : metric.unit === "pct" ? "%" : currency;
  const labelStep = mode === "quarterly" ? Math.max(1, Math.ceil(bars.length / 16)) : Math.max(1, Math.ceil(bars.length / 25));
  const hasEstimate = bars.some((bar) => bar.tier === "estimate" || bar.full !== null);
  const hasProjected = bars.some((bar) => bar.tier === "projected");
  const firstFutureIndex = bars.findIndex((bar) => bar.tier !== "actual");

  return <section id="financials-metric-chart" className="financials-chart" aria-label={`${metric.label} history`}>
    <div className="financials-chart-head">
      <h2>{metric.label} <small>{unit}</small></h2>
      <div className="financials-chart-head-actions">
        <div className="financials-chart-legend" aria-label="Financial series">
          <span><i className="actual" />Reported</span>
          {hasEstimate && <span><i className="estimate" />Estimate</span>}
          {hasProjected && <span><i className="projected" />Projected</span>}
        </div>
        <FinancialPeriodControl history={history} mode={mode} setMode={setMode} />
      </div>
    </div>
    {mixedCurrency ? <div className="financials-chart-empty">Chart unavailable for mixed reporting currencies.</div>
      : values.length === 0 ? <div className="financials-chart-empty">No reported {metric.label.toLowerCase()} values.</div>
        : <div className="financials-chart-frame">
          <div className="financials-chart-axis" aria-hidden="true">
            {ticks.map((tick, index) => <span key={index} style={{ top: `${index * 25}%` }}>{formatFinancialCompact(tick, metric, currency)}</span>)}
            {domainLow < 0 && domainHigh > 0 && <span style={{ top: `${zeroY}%` }}>{formatFinancialCompact(0, metric, currency)}</span>}
          </div>
          <div className="financials-chart-content">
            <div className="financials-chart-track" style={{ minWidth: `${bars.length * 22}px` }}>
              <div className="financials-chart-grid" aria-hidden="true">
                {ticks.map((tick, index) => <div key={index} className={`financials-chart-gridline${Math.abs(tick) < 1e-9 ? " zero" : ""}`}
                  style={{ top: `${index * 25}%` }} />)}
                {domainLow < 0 && domainHigh > 0 && <div className="financials-chart-gridline zero" style={{ top: `${zeroY}%` }} />}
              </div>
              {bars.map((bar, index) => {
                const value = bar.value;
                const total = bar.full ?? value;
                const valueY = value === null ? zeroY : y(value);
                const totalY = total === null ? zeroY : y(total);
                const top = Math.min(valueY, zeroY);
                const height = Math.abs(valueY - zeroY);
                const capHeight = bar.full !== null && value !== null ? Math.max(0, valueY - totalY) : 0;
                const note = bar.full !== null ? "Reported YTD plus full-year analyst estimate" : bar.tier === "estimate" ? "Analyst estimate" : bar.tier === "projected" ? "Projected from consensus" :
                  bar.period?.source === "derived_ytd" ? "Reported year to date" : bar.period?.source === "derived_four_quarters" ? "Sum of four reported quarters" : "Reported";
                return <div className={`financials-chart-column${index === firstFutureIndex ? " forward-start" : ""}`} key={bar.key}>
                  <AmTooltip classNames={{ root: "financials-chart-tooltip" }} title={<div className="financials-tooltip"><strong>{bar.label}</strong>
                    {bar.period && <span>{financialReportDate(bar.period.periodEnd)}</span>}
                    <b>{formatFinancialValue(total, metric, currency)}</b>
                    {bar.full !== null && <span>{formatFinancialValue(value, metric, currency)} reported YTD</span>}
                    <span>{note}</span>
                  </div>}>
                    <button type="button" className="financials-chart-bar-button"
                      aria-label={`${bar.label} ${metric.label}: ${total === null ? "not reported" : formatFinancialValue(total, metric, currency)}. ${note}`}>
                      {value !== null && <span className={`financials-chart-bar ${bar.tier}${value < 0 ? " negative" : ""}${value === 0 ? " zero" : ""}`}
                        style={{ top: `${top}%`, height: value === 0 ? 2 : `${height}%` }} />}
                      {capHeight > 0 && <span className="financials-chart-bar estimate cap" style={{ top: `${totalY}%`, height: `${capHeight}%` }} />}
                      {value === null && <span className="financials-chart-missing" style={{ top: `${zeroY}%` }}>—</span>}
                    </button>
                  </AmTooltip>
                  <span className={`financials-chart-period${bar.tier !== "actual" ? " future" : ""}`}>
                    {index % labelStep === 0 || index === bars.length - 1 || bar.period?.source === "derived_ytd" ? bar.label : ""}
                  </span>
                </div>;
              })}
            </div>
          </div>
        </div>}
  </section>;
}

export function IncomeStatement({ history, mode, metricKey, setMetricKey, changeMode, setChangeMode }: {
  history: FinancialHistory;
  mode: FinancialMode;
  metricKey: IncomeMetricKey;
  setMetricKey: (metric: IncomeMetricKey) => void;
  changeMode: ChangeMode;
  setChangeMode: (mode: ChangeMode) => void;
}) {
  const periods = history[mode];
  const latest = latestFinancialReport(history);
  const visibleMetrics = INCOME_METRICS.filter((metric) => periods.some((period) => period.values[metric.key] !== null));

  return <section className="financials-statement" aria-label="Income statement">
    <div className="financials-statement-head">
      <div className="financials-statement-heading">
        <h2>Income Statement</h2>
        {latest && <span className="financials-provenance">{financialProvenance(latest)}</span>}
      </div>
      <FinancialChangeControl changeMode={changeMode} setChangeMode={setChangeMode} />
    </div>
    <div className="financials-table-scroll" tabIndex={0} role="region" aria-label="Income statement periods">
      <table className={`financials-table${changeMode !== "off" ? " has-changes" : ""}`} aria-label="Select a metric row to view its chart">
        <thead><tr><th scope="col">Metric</th>{periods.map((period) => <Fragment key={period.key}>
          <th scope="col" className="financials-period-head" title={`Period ended ${financialReportDate(period.periodEnd)}${period.source === "derived_four_quarters" ? " · Sum of four reported quarters" : period.source === "derived_ytd" ? " · Reported year to date" : ""}`}>
            <span>{period.label}</span><small>{financialReportDate(period.periodEnd)}</small>
          </th>
          {changeMode !== "off" && <th scope="col" className="change" title="Year over year change from the matching reporting period">{changeMode === "delta" ? "Δ YoY" : "% YoY"}</th>}
        </Fragment>)}</tr></thead>
        <tbody>{visibleMetrics.map((metric) =>
          <tr key={metric.key} tabIndex={0} aria-selected={metricKey === metric.key} aria-controls="financials-metric-chart"
            aria-label={`${metric.label}${metricKey === metric.key ? ", selected" : ""}. Show chart`}
            className={[metricKey === metric.key ? "selected" : "", metric.unit === "pct" ? "is-ratio" : "", ["rev", "gp", "oi", "ni", "eps", "ocf", "fcf"].includes(metric.key) ? "is-summary" : ""].filter(Boolean).join(" ")}
            onClick={() => setMetricKey(metric.key)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setMetricKey(metric.key);
              }
            }}>
            <th scope="row" title={metric.key === "shares_outstanding" ? "Shares outstanding at period end" : metric.label}>
              <span className="financials-metric-label"><i className="financials-metric-marker" aria-hidden="true" /><span className="financials-metric-name">{metric.label}</span></span>
            </th>
            {periods.map((period) => {
              const value = period.values[metric.key];
              const prior = comparisonValue(history, mode, period, metric.key);
              const change = financialChange(value, prior, changeMode);
              return <Fragment key={period.key}>
                <td className={value === null ? "missing" : value < 0 ? "negative" : ""}>
                  {formatFinancialValue(value, metric, period.currency)}
                </td>
                {changeMode !== "off" && <td
                  className={`change ${change === null ? "missing" : change < 0 ? "negative" : change > 0 ? "positive" : ""}`}
                  title={prior === null ? "No comparable prior-year value" : `Compared with ${period.source === "derived_ytd" ? "prior-year YTD" : mode === "quarterly" ? "same quarter last year" : "prior fiscal year"}: ${formatFinancialValue(prior, metric, period.currency)}`}>
                  {formatFinancialChange(change, metric, changeMode, period.currency)}
                </td>}
              </Fragment>;
            })}
          </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

/** The book is the default; live conventional data loads only when explicitly selected. */
export function Financials({ initialPageId }: { initialPageId?: "idaho-jv-agreement" } = {}) {
  const [bookReady, setBookReady] = useState(false);
  return <div className="financial-book-page financial-book-boot">
    {!bookReady && <PageLoader label="Loading financial book" className="financial-book-loader" />}
    <FinancialBookLoadBoundary onReady={setBookReady}>
      <Suspense fallback={null}>
        <FinancialBookDesktop initialPageId={initialPageId} conventionalData={pocketBaseUrl() ? <ConventionalFinancials /> : undefined} onReady={setBookReady} manageLoading={false} />
      </Suspense>
    </FinancialBookLoadBoundary>
  </div>;
}

export function ConventionalFinancials() {
  const [data, setData] = useState<FinancialData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<FinancialMode>("quarterly");
  const [metricKey, setMetricKey] = useState<IncomeMetricKey>("rev");
  const [changeMode, setChangeMode] = useState<ChangeMode>("off");

  useEffect(() => {
    let active = true;
    fetchUamyFinancials().then((loaded) => {
      if (!active) return;
      setData(loaded);
      if (loaded.history.quarterly.length === 0 && loaded.history.annual.length > 0) setMode("annual");
    }).catch(() => {
      if (active) setError("Financial data could not be loaded.");
    });
    return () => { active = false; };
  }, []);

  const history = data?.history ?? null;
  const periods = history?.[mode] ?? [];
  const latest = useMemo(() => history ? latestFinancialReport(history) : null, [history]);
  const visibleMetrics = INCOME_METRICS.filter((metric) => periods.some((period) => period.values[metric.key] !== null));
  const activeMetricKey = visibleMetrics.some((metric) => metric.key === metricKey) ? metricKey : (visibleMetrics[0]?.key ?? metricKey);

  if (!data && !error) return <div className="financials-page"><PageLoader label="Loading financial statements" /></div>;
  if (error) return <div className="financials-page"><div className="am-empty am-empty-error">{error}</div></div>;
  if (!latest) return <div className="financials-page"><div className="am-empty">No income statement data available for UAMY.</div></div>;

  return <div className="financials-page">
    {periods.length ? <>
      <FinancialChart periods={periods} history={history!} data={data!} mode={mode} setMode={setMode} metricKey={activeMetricKey} />
      <IncomeStatement history={history!} mode={mode} metricKey={activeMetricKey} setMetricKey={setMetricKey}
        changeMode={changeMode} setChangeMode={setChangeMode} />
    </> : <div className="am-empty">No {mode} income statements available for UAMY.</div>}
  </div>;
}
