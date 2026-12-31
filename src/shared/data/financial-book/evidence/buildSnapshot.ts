import { buildBookSnapshotSummary } from "./bookSnapshotSummary";
import { createBookPeriodEnricher } from "./bookPeriodEvidence";
import { indexBookSecFacts } from "./bookSecFacts";
import { FLOW_TAGS, latestDate, quarterEnd } from "./bookEvidenceRules";
import {
INCOME_METRICS,normalizeFinancialHistory,periodLabel,
type FinancialPeriod,type RawFinancialPeriod,type ReportedEpsActual,type FinancialEstimates,
} from "../../../utils/market/financials/financials.ts";
import type { BookFinancialPeriod,FieldEvidence,FinancialBookSnapshot } from "../schema/schema.ts";

export interface SecFact {
  start?: string;
  end: string;
  val: number;
  accn: string;
  form: string;
  filed: string;
}
export interface SecCompanyFacts {
  cik: number;
  entityName: string;
  facts: Record<string, Record<string, { units: Record<string, SecFact[]> }>>;
}
export interface SecSubmissions {
  cik: string;
  filings: { recent: { accessionNumber: string[]; filingDate: string[]; reportDate: string[]; primaryDocument: string[]; form: string[] } };
}
export interface PocketBaseCapture {
  capturedAt: string;
  financials: RawFinancialPeriod[];
  earnings: Array<ReportedEpsActual & {
    has_revenue_estimate?: boolean; revenue_estimate?: number;
    has_eps_estimate?: boolean; eps_estimate?: number;
  }>;
  stocks: Array<FinancialEstimates & { updated?: string }>;
  pagination?: { financials?: boolean; earnings?: boolean };
}
export interface SnapshotInput {
  facts: SecCompanyFacts;
  submissions: SecSubmissions;
  pocketbase: PocketBaseCapture;
  asOf: string;
  refreshedAt: string;
  fromYear?: number;
  filingFacts?: Array<{
    key: string; periodStart: string; periodEnd: string; value: number;
    accession: string; form: string; publicationDate: string; note: string;
  }>;
  rejectedEpsAccessions?: string[];
}

const BALANCE_TAGS: Record<string, string[]> = {
  cashAndEquivalents: ["CashAndCashEquivalentsAtCarryingValue", "CashEquivalentsAtCarryingValue"],
  restrictedCash: ["RestrictedCashAndCashEquivalentsNoncurrent"],
  receivables: ["AccountsReceivableNetCurrent"],
  inventories: ["InventoryNet"],
  currentAssets: ["AssetsCurrent"],
  propertyPlantEquipmentNet: ["PropertyPlantAndEquipmentNet"],
  assets: ["Assets"],
  currentLiabilities: ["LiabilitiesCurrent"],
  liabilities: ["Liabilities"],
  equity: ["StockholdersEquity"],
  currentDebt: ["LongTermDebtCurrent"],
  noncurrentDebt: ["LongTermDebtNoncurrent"],
  currentOperatingLeaseLiabilities: ["OperatingLeaseLiabilityCurrent"],
  noncurrentOperatingLeaseLiabilities: ["OperatingLeaseLiabilityNoncurrent"],
  currentHeldToMaturityDebtSecurities: ["DebtSecuritiesHeldToMaturityAmortizedCostAfterAllowanceForCreditLossCurrent"],
  noncurrentHeldToMaturityDebtSecurities: ["DebtSecuritiesHeldToMaturityAmortizedCostAfterAllowanceForCreditLossNoncurrent"],
};
const quarterStart = (year: number, quarter: number) => `${year}-${["01-01", "04-01", "07-01", "10-01"][quarter - 1]}`;

/** Pure build-time projection: no credentials, transports or production mutations. */
export function buildFinancialBookSnapshot(input: SnapshotInput): FinancialBookSnapshot {
  if (String(input.facts.cik) !== "101538" || Number(input.submissions.cik) !== 101538) throw new Error("SEC issuer identity mismatch");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.asOf) || !Number.isFinite(Date.parse(`${input.asOf}T00:00:00.000Z`))
    || new Date(`${input.asOf}T00:00:00.000Z`).toISOString().slice(0, 10) !== input.asOf) throw new Error("Invalid publication cutoff");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(input.refreshedAt)
    || !Number.isFinite(Date.parse(input.refreshedAt))) throw new Error("Invalid ISO refresh timestamp");
  if (input.pocketbase.pagination?.financials || input.pocketbase.pagination?.earnings) throw new Error("Incomplete PocketBase capture; pagination must finish before publishing");
  const fromYear = input.fromYear ?? 2020;
  const {
    sources, sourceFor, factsFor, select, evidenceFor,
  } = indexBookSecFacts({
    input, fromYear,
  });
  const normalized = normalizeFinancialHistory(input.pocketbase.financials, input.pocketbase.earnings, input.asOf);
  const rows = new Map(normalized.quarterly.map((period) => [period.key, period]));
  const pbId = "qfp:financials_quarterly";
  sources.set(pbId, {
    id: pbId, kind: "pocketbase", title: "QuantFiPRO financials_quarterly UAMY read-only capture",
    url: "https://quantfipro.com", publicationDate: null, reportingPeriodEnd: null,
  });
  // New SEC quarters become available even before the optional PB collection catches up.
  for (const { fact } of factsFor(FLOW_TAGS.rev, "USD")) {
    if (!fact.start || fact.start.slice(0, 4) !== fact.end.slice(0, 4)) continue;
    const year = Number(fact.end.slice(0, 4));
    const quarter = Math.ceil(Number(fact.end.slice(5, 7)) / 3);
    if (fact.end !== quarterEnd(year, quarter)) continue;
    const key = `q${quarter}_${year}`;
    if (!rows.has(key)) {
      rows.set(key, { key, label: periodLabel(key), periodEnd: fact.end, currency: "USD", source: "sec_xbrl",
        values: Object.fromEntries(INCOME_METRICS.map((metric) => [metric.key, null])) as FinancialPeriod["values"] });
    }
  }
  const {
    enrichPeriod,
  } = createBookPeriodEnricher({
    pbId, select, evidenceFor, sourceFor, input,
  });
  const quarterly = [...rows.values()].map((period) => {
    const match = /^q([1-4])_(\d{4})$/.exec(period.key)!;
    return enrichPeriod(period, quarterStart(Number(match[2]), Number(match[1])), "quarter");
  }).filter((period) => Number(period.periodEnd.slice(0, 4)) >= fromYear).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  const annual: BookFinancialPeriod[] = [];
  const latestPeriod = quarterly[0];
  if (!latestPeriod) throw new Error("No financial history; refusing empty snapshot");
  const latestYear = Number(latestPeriod.periodEnd.slice(0, 4));
  const aggregateYear = (year: number, quarters: BookFinancialPeriod[], ytd: boolean) => {
    const raw: FinancialPeriod = {
      key: `y_${year}`, label: `${year}${ytd ? " YTD" : ""}`, periodEnd: quarters[quarters.length - 1].periodEnd, currency: "USD",
      source: ytd ? "derived_ytd" : "derived_four_quarters",
      values: Object.fromEntries(INCOME_METRICS.map((metric) => {
        const values = quarters.map((period) => period.values[metric.key]);
        const value = metric.key === "eps" || values.some((v) => v === null) ? null : metric.key === "shares_outstanding" ? values[values.length - 1] : (values as number[]).reduce((a, b) => a + b, 0);
        return [metric.key, value];
      })) as FinancialPeriod["values"],
    };
    const enriched = enrichPeriod(raw, `${year}-01-01`, ytd ? "year-to-date" : "fiscal-year");
    // Aggregated historical fallback carries its component provenance.
    for (const metric of INCOME_METRICS) {
      const evidence = enriched.evidence[metric.key];
      if (evidence?.method !== "normalized-pocketbase") continue;
      enriched.evidence[metric.key] = { ...evidence, method: "derived",
        sourceIds: [...new Set(quarters.flatMap((q) => q.evidence[metric.key]?.sourceIds ?? []))],
        publicationDate: quarters.every((q) => q.evidence[metric.key]?.publicationDate) ? latestDate(quarters.map((q) => q.evidence[metric.key]?.publicationDate)) : null,
        note: metric.key === "shares_outstanding" ? "Year-end share count; never summed." : "Sum of known matching quarterly amounts; no missing field treated as zero." };
    }
    return enriched;
  };
  for (let year = latestYear; year >= fromYear; year--) {
    const quarters = quarterly.filter((period) => period.periodEnd.startsWith(String(year))).sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
    if (!quarters.length) continue;
    const count = quarters.length;
    const ytd = year === latestYear && count < 4;
    if (!ytd && count !== 4) continue;
    if (quarters.some((period, index) => period.key !== `q${index + 1}_${year}`)) continue;
    annual.push(aggregateYear(year, quarters, ytd));
  }
  const yearToDateComparatives: BookFinancialPeriod[] = [];
  const latestQuarterNumber = Number(/^q([1-4])_/.exec(latestPeriod.key)![1]);
  if (latestQuarterNumber < 4) for (let year = latestYear - 1; year >= fromYear; year--) {
    const quarters = quarterly.filter((period) => period.periodEnd.startsWith(String(year)) && period.periodEnd <= quarterEnd(year, latestQuarterNumber))
      .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
    if (quarters.length !== latestQuarterNumber || quarters.some((period, index) => period.key !== `q${index + 1}_${year}`)) continue;
    yearToDateComparatives.push(aggregateYear(year, quarters, true));
  }
  const balanceSheets: FinancialBookSnapshot["balanceSheets"] = [];
  const instantEnds = [...new Set(factsFor(BALANCE_TAGS.assets, "USD").filter(({ fact }) => !fact.start).map(({ fact }) => fact.end))].sort().reverse();
  for (const end of instantEnds) {
    const root = select(BALANCE_TAGS.assets, "USD", undefined, end);
    if (!root) continue;
    const values: Record<string, number | null> = {};
    const evidence: Record<string, FieldEvidence> = {};
    for (const [key, tags] of Object.entries(BALANCE_TAGS)) {
      // Do not stitch different vintages into a single dated balance sheet.
      const selected = select(tags, "USD", undefined, end, root.fact.accn);
      values[key] = selected?.fact.val ?? null;
      if (selected) evidence[key] = evidenceFor(selected.fact, selected.tag, key);
    }
    if (values.currentAssets !== null && values.currentLiabilities !== null) {
      values.workingCapital = values.currentAssets - values.currentLiabilities;
      evidence.workingCapital = { sourceIds: [sourceFor(root.fact)], publicationDate: root.fact.filed, method: "derived", unit: "USD", note: "Current assets less current liabilities." };
    }
    if (values.assets !== null && values.liabilities !== null && values.equity !== null
      && Math.abs(values.assets - values.liabilities - values.equity) > 2) throw new Error(`SEC balance sheet does not reconcile at ${end}`);
    balanceSheets.push({ periodEnd: end, publicationDate: root.fact.filed, sourceId: sourceFor(root.fact),
      auditStatus: root.fact.form.startsWith("10-K") ? "audited-annual" : "unaudited-interim", values, evidence, completeStatement: false });
  }
  const {
    stock, estimateValues, stockId, earningsId, executiveSummary,
  } = buildBookSnapshotSummary({
    input, sources, latestPeriod, balanceSheets,
  });
  return {
    schemaVersion: 1, snapshotVersion: `uamy-v1-${input.refreshedAt.replace(/[^0-9]/g, "").slice(0, 14)}`,
    symbol: "UAMY", companyName: "United States Antimony Corporation", currency: "USD", lastRefresh: input.refreshedAt,
    availableThrough: input.asOf, latestReportingPeriod: latestPeriod.periodEnd, history: { quarterly, annual }, yearToDateComparatives,
    estimates: { values: Object.keys(estimateValues).length ? estimateValues : null, observedAt: stock?.updated ?? null,
      publicationDate: null, targetPeriods: Object.fromEntries(Object.keys(estimateValues).map((key) => [key, null])), sourceId: stockId,
      note: "Provider stock consensus anchors have no target-period or estimate-publication timestamps. Preserve their field labels; do not relabel next_q from the latest filed quarter. Observation time is row persistence, not analyst publication. Zero without presence evidence is unavailable." },
    calendarEstimates: input.pocketbase.earnings.filter((row) => Number.isInteger(row.quarter) && Number.isInteger(row.year)).map((row) => ({
      periodKey: `q${row.quarter}_${row.year}`, scheduledReportDate: String(row.report_date ?? ""),
      revenue: row.has_revenue_estimate === true && typeof row.revenue_estimate === "number" ? row.revenue_estimate : null,
      eps: row.has_eps_estimate === true && typeof row.eps_estimate === "number" ? row.eps_estimate : null,
      observedAt: typeof row.updated === "string" ? row.updated : null, sourceId: earningsId,
    })),
    balanceSheets, executiveSummary, sources: [...sources.values()].sort((a, b) => a.id.localeCompare(b.id)),
    omissions: [
      "Balance sheet contains selected dated consolidated SEC facts, not every face-statement line or footnote. Balance Sheet chapter remains provisional.",
      "PocketBase stock balance metrics lack per-field reporting dates; excluded from dated balance sheets.",
      "An authentic January 5, 2026 shareholder letter is identified in sources for a future chapter; it is not embedded. Research prose is editorial and carries no CEO quotation or signature.",
      "Stock estimate target periods, analyst counts and publication dates are unavailable in the existing API projection.",
      "Q4 diluted EPS is unavailable when no explicit standalone SEC fact exists; quarterly EPS is never inferred from annual EPS.",
      "Company-specific/custom XBRL tags and segment dimensions need a separate mapping audit before adding detailed balance or segment chapters.",
      "Four historical filings incorrectly tag weighted-average shares as diluted EPS. The audited accession/tag exclusions and face-statement EPS evidence override those records; unexpected new EPS outliers stop refresh for review.",
      ...(executiveSummary ? [] : ["A new reporting period needs a freshly sourced editorial summary; the previous period summary is not silently carried forward."]),
    ],
    normalization: [
      "Reuse normalizeFinancialHistory for PocketBase's missing/zero semantics, period labels and negative values.",
      "SEC reported zero remains zero; absent SEC fact remains null unless a known normalized PocketBase value exists.",
      "SEC fact selection matches duration start/end, USD unit, financial form and publication cutoff; later comparative revisions retain their actual filing date.",
      "Cash-flow quarters are differences of published YTD amounts; both operand sources and availability dates are retained.",
      "Annual EPS uses an explicit annual SEC fact. Weighted-share EPS is never summed or differenced.",
      "Capital expenditures use the existing signed-outflow convention; free cash flow equals operating cash flow plus signed PP&E purchases.",
      "Partial current year is explicitly year-to-date; compare only matching prior-year quarters.",
    ],
  };
}
