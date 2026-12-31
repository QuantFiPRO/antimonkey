export const INCOME_METRICS = [
  { key: "rev", label: "Revenue", unit: "money" },
  { key: "cogs", label: "Cost of Revenue", unit: "money" },
  { key: "gp", label: "Gross Profit", unit: "money" },
  { key: "gross_margin", label: "Gross Margin", unit: "pct", numerator: "gp" },
  { key: "rd", label: "Research & Development", unit: "money" },
  { key: "sga", label: "Selling, General & Administrative", unit: "money" },
  { key: "oi", label: "Operating Income", unit: "money" },
  { key: "operating_margin", label: "Operating Margin", unit: "pct", numerator: "oi" },
  { key: "ebitda", label: "EBITDA", unit: "money" },
  { key: "ebitda_margin", label: "EBITDA Margin", unit: "pct", numerator: "ebitda" },
  { key: "ni", label: "Net Income", unit: "money" },
  { key: "net_margin", label: "Net Margin", unit: "pct", numerator: "ni" },
  { key: "eps", label: "Diluted EPS", unit: "eps" },
  { key: "ocf", label: "Operating Cash Flow", unit: "money" },
  { key: "ocf_margin", label: "OCF Margin", unit: "pct", numerator: "ocf" },
  { key: "capex", label: "Capital Expenditure", unit: "money" },
  { key: "fcf", label: "Free Cash Flow", unit: "money" },
  { key: "sbc", label: "Stock Based Compensation", unit: "money" },
  { key: "sbc_rev", label: "SBC / Revenue", unit: "pct", numerator: "sbc" },
  { key: "fcf_margin", label: "FCF Margin", unit: "pct", numerator: "fcf" },
  { key: "buybacks", label: "Buybacks", unit: "money" },
  { key: "dividends", label: "Dividends Paid", unit: "money" },
  { key: "shares_outstanding", label: "Shares Outstanding", unit: "shares" },
] as const;

export type IncomeMetric = (typeof INCOME_METRICS)[number];
export type IncomeMetricKey = IncomeMetric["key"];
export type FinancialMode = "quarterly" | "annual";
export type ChangeMode = "off" | "delta" | "percent";

export interface FinancialPeriod {
  key: string;
  label: string;
  periodEnd: string;
  currency: string;
  source: string;
  values: Record<IncomeMetricKey, number | null>;
}

export interface FinancialHistory {
  quarterly: FinancialPeriod[];
  annual: FinancialPeriod[];
}

/** Consensus fields already collected for QFP's stock record. Zero means unavailable there. */
export interface FinancialEstimates {
  rev_est_next_q?: number;
  rev_est_next_q2?: number;
  rev_est_current_y?: number;
  rev_est_next_y?: number;
  eps_est_next_q?: number;
  eps_est_next_q2?: number;
  eps_est_current_y?: number;
  eps_est_next_y?: number;
  shares_outstanding?: number;
}

export interface FinancialData {
  history: FinancialHistory;
  estimates: FinancialEstimates | null;
}

export interface ForwardPoint {
  key: string;
  label: string;
  value: number;
  tier: "estimate" | "projected";
}

export interface ForwardSeries {
  quarterly: ForwardPoint[];
  annual: ForwardPoint[];
  currentYearCap: { key: string; full: number } | null;
}

export interface RawFinancialPeriod {
  fiscal_quarter?: unknown;
  period_date?: unknown;
  currency?: unknown;
  source?: unknown;
  [key: string]: unknown;
}

export interface ReportedEpsActual {
  quarter?: unknown;
  year?: unknown;
  eps_actual?: unknown;
  has_eps_actual?: unknown;
  report_date?: unknown;
  updated?: unknown;
}

const QUARTER = /^q([1-4])_(\d{4})$/;
const ANNUAL = /^y_(\d{4})$/;
const DIRECT_METRICS = INCOME_METRICS.filter((metric) => !("numerator" in metric));
const RATIO_METRICS = INCOME_METRICS.filter((metric): metric is Extract<IncomeMetric, { numerator: string }> => "numerator" in metric);

export function periodLabel(key: string): string {
  const quarter = QUARTER.exec(key);
  if (quarter) return `Q${quarter[1]} '${quarter[2].slice(2)}`;
  const annual = ANNUAL.exec(key);
  return annual ? annual[1] : key;
}

function withRatios(values: Record<IncomeMetricKey, number | null>): Record<IncomeMetricKey, number | null> {
  for (const metric of RATIO_METRICS) {
    const numerator = values[metric.numerator as IncomeMetricKey];
    const revenue = values.rev;
    values[metric.key] = numerator !== null && revenue !== null && revenue !== 0
      ? numerator / revenue * 100 : null;
  }
  return values;
}

function aggregatePeriods(key: string, label: string, periods: FinancialPeriod[], source: string): FinancialPeriod | null {
  if (!periods.length || periods.some((period) => period.currency !== periods[0].currency)) return null;
  const values = {} as Record<IncomeMetricKey, number | null>;
  for (const metric of DIRECT_METRICS) {
    const figures = periods.map((period) => period.values[metric.key]);
    values[metric.key] = metric.key === "shares_outstanding"
      ? periods[periods.length - 1].values.shares_outstanding
      : figures.every((figure) => figure !== null) ? figures.reduce((sum, figure) => sum + figure, 0)
        : null;
  }
  return {
    key, label, periodEnd: periods[periods.length - 1].periodEnd,
    currency: periods[0].currency, source, values: withRatios(values),
  };
}

/** The source stores unreported numeric fields as zero. Only corroborated zero EPS is present. */
export function normalizeFinancialHistory(
  records: readonly RawFinancialPeriod[],
  epsActuals: readonly ReportedEpsActual[] = [],
  today = new Date().toISOString().slice(0, 10),
): FinancialHistory {
  const latestActualByQuarter = new Map<string, ReportedEpsActual>();
  for (const row of [...epsActuals].sort((a, b) =>
    String(b.report_date ?? "").localeCompare(String(a.report_date ?? ""))
    || String(b.updated ?? "").localeCompare(String(a.updated ?? "")))) {
    if (row.has_eps_actual !== true || !Number.isFinite(row.eps_actual)
      || !Number.isInteger(row.quarter) || !Number.isInteger(row.year)) continue;
    const key = `q${row.quarter}_${row.year}`;
    if (!latestActualByQuarter.has(key)) latestActualByQuarter.set(key, row);
  }
  const reportedZeroEps = new Set(
    [...latestActualByQuarter].filter(([, row]) => row.eps_actual === 0).map(([key]) => key),
  );
  const result: FinancialHistory = { quarterly: [], annual: [] };
  const seen = new Set<string>();

  for (const record of records) {
    const key = typeof record.fiscal_quarter === "string" ? record.fiscal_quarter.toLowerCase() : "";
    const mode = QUARTER.test(key) ? "quarterly" : ANNUAL.test(key) ? "annual" : null;
    const date = typeof record.period_date === "string" ? record.period_date.slice(0, 10) : "";
    if (!mode || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || seen.has(key)) continue;
    seen.add(key);

    const values = {} as Record<IncomeMetricKey, number | null>;
    for (const metric of DIRECT_METRICS) {
      const raw = record[metric.key];
      values[metric.key] = typeof raw === "number" && Number.isFinite(raw)
        && (raw !== 0 || (metric.key === "eps" && reportedZeroEps.has(key)))
        ? raw : null;
    }
    result[mode].push({
      key,
      label: periodLabel(key),
      periodEnd: date,
      currency: typeof record.currency === "string" && record.currency.trim() ? record.currency.trim().toUpperCase() : "USD",
      source: typeof record.source === "string" ? record.source : "",
      values: withRatios(values),
    });
  }

  result.quarterly.sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  // Keep partial latest-year quarters explicitly labelled YTD, never full-year.
  const quartersByYear = new Map<string, Map<number, FinancialPeriod>>();
  for (const period of result.quarterly) {
    const match = QUARTER.exec(period.key)!;
    const quarters = quartersByYear.get(match[2]) ?? new Map<number, FinancialPeriod>();
    quarters.set(Number(match[1]), period);
    quartersByYear.set(match[2], quarters);
  }
  const filedYears = new Set(result.annual.map((period) => period.key));
  const latestYear = result.quarterly[0] ? QUARTER.exec(result.quarterly[0].key)![2] : "";
  for (const [year, quarters] of quartersByYear) {
    if (filedYears.has(`y_${year}`)) continue;
    const count = quarters.size;
    if (count !== 4 && year !== latestYear) continue;
    const ordered = Array.from({ length: count }, (_, index) => quarters.get(index + 1));
    if (!ordered.every((period) => period !== undefined)) continue;
    const isYtd = count < 4;
    const aggregate = aggregatePeriods(`y_${year}`, isYtd ? `${year} YTD` : year,
      ordered, isYtd ? "derived_ytd" : "derived_four_quarters");
    if (aggregate) result.annual.push(aggregate);
  }
  result.annual.sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  return result;
}

/** Compare the same quarter YoY, completed fiscal years, or matched YTD quarters. */
export function comparisonValue(history: FinancialHistory, mode: FinancialMode, period: FinancialPeriod, metricKey: IncomeMetricKey): number | null {
  if (mode === "quarterly") {
    const match = QUARTER.exec(period.key);
    return match ? history.quarterly.find((candidate) => candidate.key === `q${match[1]}_${Number(match[2]) - 1}`)?.values[metricKey] ?? null : null;
  }
  const match = ANNUAL.exec(period.key);
  if (!match) return null;
  const priorYear = Number(match[1]) - 1;
  if (period.source !== "derived_ytd") return history.annual.find((candidate) => candidate.key === `y_${priorYear}` && candidate.source !== "derived_ytd")?.values[metricKey] ?? null;
  const currentYear = Number(match[1]);
  const count = history.quarterly.filter((quarter) => QUARTER.exec(quarter.key)?.[2] === String(currentYear)).length;
  const prior = Array.from({ length: count }, (_, index) => history.quarterly.find((quarter) => quarter.key === `q${index + 1}_${priorYear}`));
  if (!prior.every((quarter) => quarter !== undefined)) return null;
  return aggregatePeriods("prior_ytd", "Prior YTD", prior, "derived_ytd")?.values[metricKey] ?? null;
}

export function financialChange(current: number | null, prior: number | null, mode: ChangeMode): number | null {
  if (current === null || prior === null || mode === "off") return null;
  if (mode === "delta") return current - prior;
  return prior > 0 ? (current - prior) / prior * 100 : null;
}

export function formatFinancialValue(value: number | null, metric: IncomeMetric, currency = "USD"): string {
  if (value === null) return "—";
  if (metric.unit === "pct") return `${value.toFixed(1)}%`;
  if (metric.unit === "shares") return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency,
    minimumFractionDigits: metric.unit === "eps" ? 2 : 0,
    maximumFractionDigits: metric.unit === "eps" ? 2 : 0,
  }).format(value);
}

export function formatFinancialCompact(value: number, metric: IncomeMetric, currency = "USD"): string {
  if (metric.unit === "pct") return `${value.toFixed(0)}%`;
  return new Intl.NumberFormat("en-US", {
    ...(metric.unit === "shares" ? {} : { style: "currency" as const, currency }),
    notation: metric.unit === "eps" ? "standard" : "compact",
    maximumFractionDigits: metric.unit === "eps" ? 2 : 1,
    minimumFractionDigits: metric.unit === "eps" ? 2 : 0,
  }).format(value);
}

export function formatFinancialChange(value: number | null, metric: IncomeMetric, mode: ChangeMode, currency = "USD"): string {
  if (value === null) return "—";
  const formatted = mode === "percent" ? `${Math.abs(value).toFixed(1)}%`
    : metric.unit === "pct" ? `${Math.abs(value).toFixed(1)} pp`
      : formatFinancialValue(Math.abs(value), metric, currency);
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatted}`;
}
