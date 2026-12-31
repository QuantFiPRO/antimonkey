import type { FinancialEstimates, FinancialPeriod, IncomeMetricKey } from "../../../utils/market/financials/financials";

export interface BookSource {
  id: string;
  title: string;
  url: string;
  kind: "sec-filing" | "sec-companyfacts" | "pocketbase" | "company-disclosure";
  publicationDate: string | null;
  reportingPeriodEnd: string | null;
  accession?: string;
}

export interface FieldEvidence {
  sourceIds: string[];
  publicationDate: string | null;
  method: "reported" | "normalized-pocketbase" | "difference-of-ytd" | "derived";
  xbrlTag?: string;
  unit: "USD" | "USD/shares" | "shares" | "percent";
  note?: string;
}

export interface BookFinancialPeriod extends FinancialPeriod {
  periodStart: string;
  presentation: "quarter" | "fiscal-year" | "year-to-date";
  publicationDate: string | null;
  operatingExpenses: number | null;
  evidence: Partial<Record<IncomeMetricKey | "operatingExpenses", FieldEvidence>>;
}

export interface BalanceSheetSnapshot {
  periodEnd: string;
  publicationDate: string;
  sourceId: string;
  auditStatus: "unaudited-interim" | "audited-annual";
  // Selected dated, consolidated SEC facts; this is not a complete statement.
  values: Record<string, number | null>;
  evidence: Record<string, FieldEvidence>;
  completeStatement: false;
}

export interface SummaryParagraph {
  text: string;
  sourceIds: string[];
}

export interface FinancialBookSnapshot {
  schemaVersion: 1;
  snapshotVersion: string;
  symbol: "UAMY";
  companyName: string;
  currency: "USD";
  lastRefresh: string;
  availableThrough: string;
  latestReportingPeriod: string;
  history: { quarterly: BookFinancialPeriod[]; annual: BookFinancialPeriod[] };
  yearToDateComparatives: BookFinancialPeriod[];
  estimates: {
    values: FinancialEstimates | null;
    observedAt: string | null;
    publicationDate: null;
    targetPeriods: Record<string, string | null>;
    sourceId: string;
    note: string;
  };
  calendarEstimates: Array<{
    periodKey: string;
    scheduledReportDate: string;
    revenue: number | null;
    eps: number | null;
    observedAt: string | null;
    sourceId: string;
  }>;
  balanceSheets: BalanceSheetSnapshot[];
  executiveSummary: {
    title: string;
    reportingPeriodEnd: string;
    publicationDate: string;
    paragraphs: SummaryParagraph[];
    editorialStatus: "sourced-research-summary";
    refreshRequired: boolean;
  } | null;
  sources: BookSource[];
  omissions: string[];
  normalization: string[];
}
