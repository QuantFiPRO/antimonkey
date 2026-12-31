import type { FinancialEstimates, FinancialHistory, FinancialMode, ForwardPoint, ForwardSeries, IncomeMetricKey } from "../financials";

const clampGrowth = (value: number) => Math.min(0.85, Math.max(-0.35, value));
const empty = (): ForwardSeries => ({ quarterly: [], annual: [], currentYearCap: null });

/** QFP's consensus anchors and decaying outer revenue/EPS/NI projection, for the UAMY chart. */
export function buildFinancialForwardSeries(metricKey: IncomeMetricKey, history: FinancialHistory, estimates: FinancialEstimates | null): ForwardSeries {
  if (!estimates || !["rev", "eps", "ni"].includes(metricKey) || !history.quarterly.length) return empty();
  const latest = /^q([1-4])_(\d{4})$/.exec(history.quarterly[0].key);
  if (!latest) return empty();
  const currentYear = Number(latest[2]);
  const lastQuarter = Number(latest[1]);
  const shares = estimates.shares_outstanding ?? 0;
  if (metricKey === "ni" && shares <= 0) return empty();
  const factor = metricKey === "ni" ? shares : 1;
  const prefix = metricKey === "rev" ? "rev" : "eps";
  const nextQ = (prefix === "rev" ? estimates.rev_est_next_q : estimates.eps_est_next_q) || 0;
  const nextQ2 = (prefix === "rev" ? estimates.rev_est_next_q2 : estimates.eps_est_next_q2) || 0;
  const currentFY = ((prefix === "rev" ? estimates.rev_est_current_y : estimates.eps_est_current_y) || 0) * factor;
  const nextFY = ((prefix === "rev" ? estimates.rev_est_next_y : estimates.eps_est_next_y) || 0) * factor;
  if (![nextQ, nextQ2, currentFY, nextFY].some((value) => value !== 0)) return empty();
  const baseGrowth = currentFY > 0 && nextFY > 0 ? clampGrowth(nextFY / currentFY - 1) : 0.08;
  const annual: ForwardPoint[] = [];
  if (nextFY !== 0) annual.push({ key: `y_${currentYear + 1}`, label: String(currentYear + 1), value: nextFY, tier: "estimate" });
  let base = nextFY || currentFY;
  const baseYear = nextFY !== 0 ? currentYear + 1 : currentYear;
  if (base !== 0) for (let k = 1; k <= 2; k++) {
    base *= 1 + 0.04 + (baseGrowth - 0.04) * 0.55 ** k;
    annual.push({ key: `y_${baseYear + k}`, label: String(baseYear + k), value: base, tier: "projected" });
  }

  const ytd = history.annual.find((period) => period.key === `y_${currentYear}` && period.source === "derived_ytd")?.values[metricKey];
  const currentYearCap = ytd !== null && ytd !== undefined && ytd > 0 && currentFY > ytd
    ? { key: `y_${currentYear}`, full: currentFY } : null;
  if (metricKey === "ni") {
    const recentPeak = Math.max(0, ...history.annual.slice(0, 3).map((period) => Math.abs(period.values.ni ?? 0)));
    if (recentPeak > 0 && Math.abs(nextFY || currentFY) < recentPeak * 0.2) return empty();
  }

  const quarterly: ForwardPoint[] = [];
  let quarter = lastQuarter;
  let year = currentYear;
  for (let index = 0; index < 6; index++) {
    quarter = quarter === 4 ? 1 : quarter + 1;
    if (quarter === 1) year++;
    const consensus = (index === 0 ? nextQ : index === 1 ? nextQ2 : 0) * factor;
    let value = consensus;
    let tier: ForwardPoint["tier"] = "estimate";
    if (value === 0) {
      tier = "projected";
      const yearAgo = history.quarterly.find((period) => period.key === `q${quarter}_${year - 1}`)?.values[metricKey];
      value = yearAgo !== null && yearAgo !== undefined && yearAgo !== 0
        ? yearAgo * (1 + baseGrowth)
        : quarterly.length ? quarterly[quarterly.length - 1].value * (1 + baseGrowth) ** 0.25 : 0;
    }
    if (value === 0) break;
    quarterly.push({ key: `q${quarter}_${year}`, label: `Q${quarter} '${String(year).slice(2)}`, value, tier });
  }
  return { quarterly, annual, currentYearCap };
}

export function forwardPointsForMode(series: ForwardSeries, mode: FinancialMode): ForwardPoint[] {
  return mode === "annual" ? series.annual : series.quarterly;
}
