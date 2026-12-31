import { formatBookChange } from "./bookChange";
import type { FinancialBookSnapshot } from "../../../shared/data/financial-book/schema/schema";
import { financialBookComparisonValue } from "../../../shared/data/financial-book/market/comparison";
import { financialChange,type FinancialMode,type IncomeMetricKey } from "../../../shared/utils/market/financials/financials";
import { shareholderLetter,type ShareholderLetterPage } from "../../../shared/data/financial-book/company/shareholderLetter";
import { secShareholderLetterPages } from "./print/secLetterLayout";

export interface BookStatementRow {
  key: IncomeMetricKey | "operatingExpenses";
  label: string;
  current: number | null;
  prior: number | null;
  changePercent: number | null;
  unit: "USD" | "USD/shares";
  emphasis: boolean;
  sourceIds: string[];
}

/** This same model feeds printed textures and a semantic HTML table. */
export function buildStatementModel(snapshot: FinancialBookSnapshot, mode: FinancialMode = "quarterly", periodKey?: string) {
  const periods = snapshot.history[mode];
  const period = periodKey ? periods.find((candidate) => candidate.key === periodKey) : periods[0];
  if (!period) throw new Error(`No reported ${mode} period is available${periodKey ? ` for ${periodKey}` : ""}.`);
  const definitions: Array<{ key: BookStatementRow["key"]; label: string; emphasis?: boolean }> = [
    { key: "rev", label: "Revenue" },
    { key: "cogs", label: "Cost of revenue" },
    { key: "gp", label: "Gross profit", emphasis: true },
    { key: "operatingExpenses", label: "Operating expenses" },
    { key: "oi", label: "Operating income / (loss)", emphasis: true },
    { key: "ni", label: "Net income / (loss)", emphasis: true },
    { key: "eps", label: "Diluted EPS" },
  ];
  const rows: BookStatementRow[] = definitions.map((definition) => {
    const current = definition.key === "operatingExpenses" ? period.operatingExpenses : period.values[definition.key];
    const prior = financialBookComparisonValue(snapshot, mode, period, definition.key);
    return {
      ...definition,
      current, prior, changePercent: financialChange(current, prior, "percent"),
      unit: definition.key === "eps" ? "USD/shares" : "USD",
      emphasis: definition.emphasis ?? false,
      sourceIds: period.evidence[definition.key]?.sourceIds ?? [],
    };
  });
  const priorMatch = /^(?:q([1-4])_|y_)(\d{4})$/.exec(period.key);
  const priorLabel = priorMatch ? mode === "quarterly" ? `Q${priorMatch[1]} ${Number(priorMatch[2]) - 1}`
    : `${Number(priorMatch[2]) - 1}${period.presentation === "year-to-date" ? " matched YTD" : ""}` : "Prior year";
  const sourceIds = [...new Set(rows.flatMap((row) => row.sourceIds))];
  return {
    mode, period, rows, priorLabel,
    currentLabel: mode === "quarterly" ? `Q${priorMatch?.[1]} ${priorMatch?.[2]}` : period.label,
    sourceIds,
    sources: snapshot.sources.filter((source) => sourceIds.includes(source.id)),
    showChangeColumn: rows.some((row) => row.changePercent !== null),
    chart: [...periods].filter((candidate) => candidate.presentation !== "year-to-date" && candidate.periodEnd <= period.periodEnd).sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)).map((candidate) => ({
      key: candidate.key, label: candidate.label, revenue: candidate.values.rev, netIncome: candidate.values.ni,
    })),
    changeNote: "Y/Y is omitted when the prior value is zero, negative, or unavailable. Costs are positive reported expenses; losses appear in parentheses.",
    units: "USD millions, except diluted earnings per share",
  };
}

/** Cash PP&E purchases retain their signed-outflow convention; FCF is not GAAP earnings. */
export function buildCashFlowModel(snapshot: FinancialBookSnapshot, mode: FinancialMode = "quarterly", periodKey?: string) {
  const statement = buildStatementModel(snapshot, mode, periodKey);
  const definitions = [
    { key: "ocf", label: "Operating cash flow", emphasis: false },
    { key: "capex", label: "Cash PP&E purchases", emphasis: false },
    { key: "fcf", label: "Free cash flow", emphasis: true },
  ] as const;
  const rows: BookStatementRow[] = definitions.map((definition) => ({
    ...definition, unit: "USD", current: statement.period.values[definition.key],
    prior: financialBookComparisonValue(snapshot, mode, statement.period, definition.key),
    changePercent: financialChange(statement.period.values[definition.key], financialBookComparisonValue(snapshot, mode, statement.period, definition.key), "percent"),
    sourceIds: statement.period.evidence[definition.key]?.sourceIds ?? [],
  }));
  const sourceIds = [...new Set(rows.flatMap((row) => row.sourceIds))];
  const year = statement.period.periodEnd.slice(0, 4);
  const yearToDate = snapshot.history.annual.find((period) => period.presentation === "year-to-date" && period.periodEnd <= statement.period.periodEnd && period.periodEnd.startsWith(year)) ?? null;
  return {
    ...statement, rows, sourceIds, sources: snapshot.sources.filter((source) => sourceIds.includes(source.id)), yearToDate,
    showChangeColumn: rows.some((row) => row.changePercent !== null),
    chart: snapshot.history[mode].filter((period) => period.presentation !== "year-to-date" && period.periodEnd <= statement.period.periodEnd).sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)).map((period) => ({
      key: period.key, label: period.label, operatingCashFlow: period.values.ocf, capex: period.values.capex, freeCashFlow: period.values.fcf,
    })),
    derivedQuarter: mode === "quarterly" && ["ocf", "capex"].some((key) => statement.period.evidence[key as IncomeMetricKey]?.method === "difference-of-ytd"),
    definition: "Free cash flow is operating cash flow plus signed cash purchases of property, plant and equipment. It excludes grant proceeds and noncash additions; it is a derived research measure.",
    changeNote: "Cash outflows appear in parentheses. Y/Y is omitted when the prior value is zero, negative or unavailable; dollar changes remain meaningful.",
    units: "USD millions · cash purchases shown as outflows",
  };
}

/** Completed fiscal years and an explicitly separate interim window; no annualization. */
export function buildHistoricalModel(snapshot: FinancialBookSnapshot) {
  const annual = [...snapshot.history.annual].filter((period) => period.presentation === "fiscal-year").sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
  const ytd = snapshot.history.annual.find((period) => period.presentation === "year-to-date") ?? null;
  const chart = annual.map((period) => ({
    key: period.key, label: period.label, periodEnd: period.periodEnd, publicationDate: period.publicationDate,
    revenue: period.values.rev, operatingIncome: period.values.oi, netIncome: period.values.ni,
    operatingCashFlow: period.values.ocf, capex: period.values.capex, freeCashFlow: period.values.fcf,
  }));
  const latest = annual[annual.length - 1] ?? null;
  const prior = annual[annual.length - 2] ?? null;
  const sourceIds = [...new Set([...annual, ...(ytd ? [ytd] : [])].flatMap((period) => ["rev", "oi", "ni", "ocf", "capex", "fcf"].flatMap((key) => period.evidence[key as IncomeMetricKey]?.sourceIds ?? [])))];
  const insights = latest && prior ? [
    { label: `${latest.label} REVENUE`, value: latest.values.rev, text: `Revenue was $${formatBookValue(latest.values.rev)} million in ${latest.label}, compared with $${formatBookValue(prior.values.rev)} million in ${prior.label}.`, sourceIds: [...new Set([...(latest.evidence.rev?.sourceIds ?? []), ...(prior.evidence.rev?.sourceIds ?? [])])] },
    { label: `${latest.label} OPERATING RESULT`, value: latest.values.oi, text: `The same year recorded an operating ${latest.values.oi !== null && latest.values.oi < 0 ? "loss" : "result"} of $${formatBookValue(latest.values.oi)} million. Revenue growth and profitability are distinct outcomes.`, sourceIds: latest.evidence.oi?.sourceIds ?? [] },
    { label: `${latest.label} CASH PP&E PURCHASES`, value: latest.values.capex, text: `Cash PP&E purchases were $${formatBookValue(latest.values.capex)} million. Free cash flow was $${formatBookValue(latest.values.fcf)} million after these purchases.`, sourceIds: [...new Set([...(latest.evidence.capex?.sourceIds ?? []), ...(latest.evidence.fcf?.sourceIds ?? [])])] },
  ] : [];
  return {
    annual, chart, ytd, latest, prior, sourceIds, insights,
    revenueGrowth: latest && prior ? financialChange(latest.values.rev, prior.values.rev, "percent") : null,
    sources: snapshot.sources.filter((source) => sourceIds.includes(source.id)),
    note: "Charts compare completed fiscal years only. The current YTD window is shown separately and is not annualized. Comparative revisions retain the publication dates of their cited filings.",
  };
}

export function formatBookValue(value: number | null, unit: BookStatementRow["unit"] = "USD") {
  if (value === null) return "—";
  const absolute = Math.abs(value);
  const figure = unit === "USD/shares" ? `$${absolute.toFixed(2)}` : absolute === 0 ? "0.000" : (absolute / 1_000_000).toFixed(3);
  return value < 0 ? `(${figure})` : figure;
}

export { formatBookChange };

export function buildAccessibleBook(snapshot: FinancialBookSnapshot, mode: FinancialMode = "quarterly", periodKey?: string, letterPages: readonly ShareholderLetterPage[] = secShareholderLetterPages()) {
  const statement = buildStatementModel(snapshot, mode, periodKey);
  return {
    companyName: snapshot.companyName,
    snapshotVersion: snapshot.snapshotVersion,
    lastRefresh: snapshot.lastRefresh,
    shareholderLetter,
    shareholderLetterPages: letterPages,
    statement,
    cashFlow: buildCashFlowModel(snapshot, mode, periodKey),
    historical: buildHistoricalModel(snapshot),
    periods: snapshot.history[mode].map(({ key, label, periodEnd, presentation }) => ({ key, label, periodEnd, presentation })),
    allReportedPeriods: snapshot.history,
    sources: snapshot.sources.map((source) => source.url === shareholderLetter.source.url
      ? { ...source, title: shareholderLetter.source.title } : source),
    omissions: snapshot.omissions.map((omission) => omission.startsWith("An authentic January 5, 2026 shareholder letter")
      ? "The January 5, 2026 letter is archival correspondence. Public presentation links to the complete SEC exhibit; private supplied-PDF text is kept outside the public build graph."
      : omission),
  };
}

export { EVIDENCE_MARKS, evidenceMark, printedMark, bookChangeLabel, buildInterimStatement, statementNotes, buildQuarterlyMatrix, buildQuarterlySeries, buildAnnualRecord, interimHeading, interimShortLabel } from "./research/interimStatement";
