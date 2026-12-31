import { comparisonValue, type FinancialMode, type IncomeMetricKey } from "../../../utils/market/financials/financials";
import type { BookFinancialPeriod, FinancialBookSnapshot } from "../schema/schema";

/** Match fiscal duration and use disclosed weighted EPS for an annual YTD comparison. */
export function financialBookComparisonValue(
  snapshot: FinancialBookSnapshot,
  mode: FinancialMode,
  period: BookFinancialPeriod,
  key: IncomeMetricKey | "operatingExpenses",
): number | null {
  const year = Number(period.periodEnd.slice(0, 4));
  if (mode === "annual" && period.presentation === "year-to-date") {
    const comparable = snapshot.yearToDateComparatives.find((candidate) =>
      candidate.periodStart === `${year - 1}-01-01`
      && candidate.periodEnd === `${year - 1}-${period.periodEnd.slice(5)}`);
    return key === "operatingExpenses" ? comparable?.operatingExpenses ?? null : comparable?.values[key] ?? null;
  }
  if (key !== "operatingExpenses") return comparisonValue(snapshot.history, mode, period, key);
  const comparable = mode === "quarterly"
    ? snapshot.history.quarterly.find((candidate) => candidate.key === period.key.replace(/\d{4}$/, String(year - 1)))
    : snapshot.history.annual.find((candidate) => candidate.key === `y_${year - 1}` && candidate.presentation === "fiscal-year");
  return comparable?.operatingExpenses ?? null;
}
