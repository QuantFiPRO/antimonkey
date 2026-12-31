import type { BookFinancialPeriod,FinancialBookSnapshot } from "../../../../shared/data/financial-book/schema/schema";
import { financialBookComparisonValue } from "../../../../shared/data/financial-book/market/comparison";
import type { IncomeMetricKey } from "../../../../shared/utils/market/financials/financials";
import type { BookStatementRow } from "../content";
import { formatBookChange } from "../bookChange";

/* ---------------------------------------------------------------------------
 * V5 print models. Every figure comes from the bundled audited snapshot or the
 * existing SEC reconciliation above; nothing here interpolates or annualizes.
 * ------------------------------------------------------------------------- */

type EvidenceKey = IncomeMetricKey | "operatingExpenses";

/**
 * Typographic evidence marks shared by printed tables and the detailed view.
 * The page prints only the † legend; the research-database note lives with the
 * provenance in the detailed text view.
 */
export const EVIDENCE_MARKS = {
  "difference-of-ytd": { mark: "†", text: "Derived from published year-to-date statements.", printed: true },
  "normalized-pocketbase": { mark: "‡", text: "Normalized research-database value; no compatible SEC fact.", printed: false },
} as const;

export function evidenceMark(period: BookFinancialPeriod | null | undefined, key: EvidenceKey): "" | "†" | "‡" {
  const method = period?.evidence[key]?.method;
  return method === "difference-of-ytd" ? "†" : method === "normalized-pocketbase" ? "‡" : "";
}

/** The mark a printed page carries; unprinted marks stay in the detailed view. */
export function printedMark(mark: "" | "†" | "‡"): "" | "†" {
  return mark === "†" ? "†" : "";
}

const signedMillions = (value: number) => {
  const millions = Math.abs(value) / 1_000_000;
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}$${millions >= 100 ? millions.toFixed(0) : millions.toFixed(2)}M`;
};

/**
 * The actual change on the comparison period: a percentage when it means
 * something (positive base, same sign, under 1,000%), otherwise the signed
 * dollar change, which is always meaningful. Never "n/m".
 */
export function bookChangeLabel(current: number | null, prior: number | null): string {
  if (current === null || prior === null) return "—";
  if (prior === 0 && current === 0) return "—";
  if (prior > 0 && current >= 0) {
    const change = (current - prior) / prior * 100;
    if (Math.abs(change) < 1000) return formatBookChange(change);
  }
  return signedMillions(current - prior);
}

const MONTH_WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const periodMonths = (period: BookFinancialPeriod) => Number(period.periodEnd.slice(5, 7)) - Number(period.periodStart.slice(5, 7)) + 1;

/** "9M 2026": the interim period's own length, never a fixed half-year. */
export function interimShortLabel(period: BookFinancialPeriod) {
  return `${periodMonths(period)}M ${period.periodEnd.slice(0, 4)}`;
}

/** "Nine months ended September 30", from the interim period itself. */
export function interimHeading(period: BookFinancialPeriod) {
  const monthDay = new Date(`${period.periodEnd}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  return `${MONTH_WORDS[periodMonths(period)]} months ended ${monthDay}`;
}

function latestYearToDate(snapshot: FinancialBookSnapshot, periodEnd: string) {
  return snapshot.history.annual.find((period) => period.presentation === "year-to-date" && period.periodEnd === periodEnd) ?? null;
}

interface InterimRowDefinition { key: EvidenceKey; label: string; emphasis?: boolean; subtotal?: boolean }
const INCOME_ROWS: InterimRowDefinition[] = [
  { key: "rev", label: "Revenue", emphasis: true },
  { key: "cogs", label: "Cost of revenue" },
  { key: "gp", label: "Gross profit", subtotal: true },
  { key: "operatingExpenses", label: "Operating expenses" },
  { key: "oi", label: "Operating income (loss)", subtotal: true },
  { key: "ni", label: "Net income (loss)", emphasis: true, subtotal: true },
  { key: "eps", label: "Diluted EPS" },
];
const CASH_ROWS: InterimRowDefinition[] = [
  { key: "ocf", label: "Operating cash flow", emphasis: true },
  { key: "capex", label: "Purchases of PP&E" },
  { key: "fcf", label: "Free cash flow", subtotal: true, emphasis: true },
];

function periodValue(period: BookFinancialPeriod | null | undefined, key: EvidenceKey): number | null {
  if (!period) return null;
  return key === "operatingExpenses" ? period.operatingExpenses : period.values[key];
}

/**
 * The 10-Q presentation: three months and year-to-date months ended on the
 * latest reporting date, each against the matching prior-year period through
 * the existing SEC comparison logic.
 */
export function buildInterimStatement(snapshot: FinancialBookSnapshot, kind: "income" | "cash") {
  const quarter = snapshot.history.quarterly[0];
  if (!quarter) throw new Error("No reported quarter is available.");
  const ytd = latestYearToDate(snapshot, quarter.periodEnd);
  const year = Number(quarter.periodEnd.slice(0, 4));
  const priorQuarter = snapshot.history.quarterly.find((period) => period.key === quarter.key.replace(/\d{4}$/, String(year - 1))) ?? null;
  const priorYtd = ytd ? snapshot.yearToDateComparatives.find((period) => period.periodStart === `${year - 1}-01-01` && period.periodEnd === `${year - 1}${ytd.periodEnd.slice(4)}`) ?? null : null;
  const definitions = kind === "income" ? INCOME_ROWS : CASH_ROWS;
  const rows = definitions.map((definition) => {
    const values = {
      quarter: periodValue(quarter, definition.key),
      priorQuarter: financialBookComparisonValue(snapshot, "quarterly", quarter, definition.key),
      ytd: periodValue(ytd, definition.key),
      priorYtd: ytd ? financialBookComparisonValue(snapshot, "annual", ytd, definition.key) : null,
    };
    const unit: BookStatementRow["unit"] = definition.key === "eps" ? "USD/shares" : "USD";
    return {
      ...definition, ...values, unit,
      marks: { quarter: evidenceMark(quarter, definition.key), priorQuarter: evidenceMark(priorQuarter, definition.key), ytd: evidenceMark(ytd, definition.key), priorYtd: evidenceMark(priorYtd, definition.key) },
      quarterChange: bookChangeLabel(values.quarter, values.priorQuarter),
      ytdChange: bookChangeLabel(values.ytd, values.priorYtd),
    };
  });
  const quarterNumber = Number(/^q([1-4])_/.exec(quarter.key)?.[1] ?? 0);
  const monthDay = new Date(`${quarter.periodEnd}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  const ytdMonths = ytd ? Number(ytd.periodEnd.slice(5, 7)) - Number(ytd.periodStart.slice(5, 7)) + 1 : 0;
  const sourceIds = [...new Set([quarter, ytd].flatMap((period) => period ? definitions.flatMap((definition) => period.evidence[definition.key]?.sourceIds ?? []) : []))];
  const margin = (gp: number | null, rev: number | null) => gp === null || rev === null || rev === 0 ? null : gp / rev * 100;
  return {
    kind, quarter, priorQuarter, ytd, priorYtd, rows, year, quarterNumber,
    quarterTitle: `Q${quarterNumber} ${year}`,
    quarterHeading: `Three months ended ${monthDay}`,
    ytdHeading: ytd ? `${MONTH_WORDS[ytdMonths]} months ended ${monthDay}` : null,
    periodEndLabel: `${monthDay}, ${year}`,
    auditStatus: quarter.presentation === "fiscal-year" ? "audited" : "unaudited",
    grossMargin: kind === "income" ? {
      quarter: margin(quarter.values.gp, quarter.values.rev), priorQuarter: margin(priorQuarter?.values.gp ?? null, priorQuarter?.values.rev ?? null),
      ytd: margin(ytd?.values.gp ?? null, ytd?.values.rev ?? null), priorYtd: margin(priorYtd?.values.gp ?? null, priorYtd?.values.rev ?? null),
    } : null,
    /** Operating income over revenue, the same derived ratio as gross margin. */
    operatingMargin: kind === "income" ? {
      quarter: margin(quarter.values.oi, quarter.values.rev), priorQuarter: margin(priorQuarter?.values.oi ?? null, priorQuarter?.values.rev ?? null),
      ytd: margin(ytd?.values.oi ?? null, ytd?.values.rev ?? null), priorYtd: margin(priorYtd?.values.oi ?? null, priorYtd?.values.rev ?? null),
    } : null,
    sources: snapshot.sources.filter((source) => sourceIds.includes(source.id)),
    marksUsed: [...new Set(rows.flatMap((row) => Object.values(row.marks)).filter(Boolean))] as Array<"†" | "‡">,
  };
}

/**
 * Sourced research notes for the statement pages. They print only for the exact
 * reporting period they were reviewed against; a refreshed snapshot without a
 * matching review prints no stale commentary.
 */
const NOTE_SELECTION: Record<string, { income: number[]; cash: number[] }> = {
  "2026-06-30": { income: [1, 3], cash: [4, 2] },
  "2026-09-30": { income: [1, 2, 4], cash: [3, 5] },
};
/**
 * Clauses a printed note omits. The underlying value and the full sourced
 * sentence stay in the detailed view; the edit must match the reviewed text
 * exactly, so a refreshed summary never loses a different clause.
 */
const PRINTED_OMISSIONS: Record<string, Record<number, string>> = {
  "2026-06-30": { 1: "; diluted EPS was reported as nil" },
};
export function statementNotes(snapshot: FinancialBookSnapshot, kind: "income" | "cash") {
  const summary = snapshot.executiveSummary;
  if (!summary) return [];
  const selection = NOTE_SELECTION[summary.reportingPeriodEnd];
  if (!selection || summary.refreshRequired || summary.reportingPeriodEnd !== snapshot.history.quarterly[0]?.periodEnd) return [];
  return selection[kind].flatMap((index) => {
    const paragraph = summary.paragraphs[index];
    if (!paragraph) return [];
    const omission = PRINTED_OMISSIONS[summary.reportingPeriodEnd]?.[index];
    if (omission && !paragraph.text.includes(omission)) throw new Error(`Reviewed note ${index} changed; review its printed omission.`);
    return [{
      text: omission ? paragraph.text.replace(omission, "") : paragraph.text,
      fullText: paragraph.text,
      sources: snapshot.sources.filter((source) => paragraph.sourceIds.includes(source.id)),
    }];
  });
}

export interface QuarterlyMatrixCell { value: number | null; mark: "" | "†" | "‡"; period: BookFinancialPeriod | null }
/** Fiscal years down, quarters across, with the completed-year total and a separate year-to-date. */
export function buildQuarterlyMatrix(snapshot: FinancialBookSnapshot, key: IncomeMetricKey) {
  const years = [...new Set(snapshot.history.quarterly.map((period) => Number(period.periodEnd.slice(0, 4))))].sort((a, b) => a - b);
  const rows = years.map((year) => {
    const quarters: QuarterlyMatrixCell[] = [1, 2, 3, 4].map((quarter) => {
      const period = snapshot.history.quarterly.find((candidate) => candidate.key === `q${quarter}_${year}`) ?? null;
      return { value: period?.values[key] ?? null, mark: evidenceMark(period, key), period };
    });
    const fiscal = snapshot.history.annual.find((period) => period.key === `y_${year}` && period.presentation === "fiscal-year") ?? null;
    const interim = fiscal ? null : snapshot.history.annual.find((period) => period.key === `y_${year}` && period.presentation === "year-to-date") ?? null;
    return {
      year, quarters,
      fiscalYear: fiscal ? { value: fiscal.values[key], period: fiscal } : null,
      yearToDate: interim ? { value: interim.values[key], period: interim, months: Number(interim.periodEnd.slice(5, 7)) } : null,
    };
  });
  const values = rows.flatMap((row) => row.quarters.map((cell) => cell.value)).filter((value): value is number => value !== null);
  return { key, rows, max: Math.max(0, ...values), min: Math.min(0, ...values), marksUsed: [...new Set(rows.flatMap((row) => row.quarters.map((cell) => cell.mark)).filter(Boolean))] as Array<"†" | "‡"> };
}

/** All reported quarters in time order; missing observations stay null. */
export function buildQuarterlySeries(snapshot: FinancialBookSnapshot, keys: readonly IncomeMetricKey[]) {
  return [...snapshot.history.quarterly].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)).map((period) => ({
    key: period.key, year: Number(period.periodEnd.slice(0, 4)), quarter: Number(/^q([1-4])_/.exec(period.key)?.[1] ?? 0),
    values: Object.fromEntries(keys.map((key) => [key, period.values[key]])) as Record<IncomeMetricKey, number | null>,
    marks: Object.fromEntries(keys.map((key) => [key, evidenceMark(period, key)])) as Record<IncomeMetricKey, "" | "†" | "‡">,
  }));
}

/** Completed fiscal years plus the current interim period, kept explicitly separate. */
export function buildAnnualRecord(snapshot: FinancialBookSnapshot) {
  const fiscal = [...snapshot.history.annual].filter((period) => period.presentation === "fiscal-year").sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
  const interim = snapshot.history.annual.find((period) => period.presentation === "year-to-date") ?? null;
  const interimYear = interim ? Number(interim.periodEnd.slice(0, 4)) : 0;
  const interimPrior = interim ? snapshot.yearToDateComparatives.find((period) => period.periodStart === `${interimYear - 1}-01-01` && period.periodEnd === `${interimYear - 1}${interim.periodEnd.slice(4)}`) ?? null : null;
  const margin = (period: BookFinancialPeriod, key: "gp" | "oi") => period.values.rev && period.values[key] !== null ? period.values[key] / period.values.rev * 100 : null;
  const sourceIds = [...new Set([...fiscal, ...(interim ? [interim] : [])].flatMap((period) => Object.values(period.evidence).flatMap((evidence) => evidence?.sourceIds ?? [])))];
  return {
    fiscal, interim, interimPrior,
    margins: fiscal.map((period) => ({ key: period.key, label: period.label, gross: margin(period, "gp"), operating: margin(period, "oi") })),
    sources: snapshot.sources.filter((source) => sourceIds.includes(source.id) && source.kind === "sec-filing"),
  };
}
