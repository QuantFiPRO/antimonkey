import type { ChangeMode, FinancialHistory, FinancialPeriod } from "../financials";

/** Presentation only: never aggregate, convert or replace a financial value. */
export function latestFinancialReport(history: FinancialHistory): FinancialPeriod | null {
  return [...history.quarterly, ...history.annual]
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0] ?? null;
}

export function financialReportDate(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

export function financialProvenance(period: FinancialPeriod): string {
  const source = /edgar/i.test(period.source) ? "SEC EDGAR XBRL via QuantFiPRO" : "QuantFiPRO curated";
  return `${source} · Latest report ${period.label} · ${financialReportDate(period.periodEnd)}`;
}

export function toggleFinancialChange(current: ChangeMode, requested: Exclude<ChangeMode, "off">): ChangeMode {
  return current === requested ? "off" : requested;
}
