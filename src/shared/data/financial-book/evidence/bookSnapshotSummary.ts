import type { FinancialEstimates } from "../../../utils/market/financials/financials.ts";
import type { BookFinancialPeriod,BookSource,FinancialBookSnapshot } from "../schema/schema.ts";
import type { SnapshotInput } from "./buildSnapshot";
import type { BalanceSheetSnapshot } from "../schema/schema";

interface BuildBookSnapshotSummaryOptions {
  input: SnapshotInput;
  sources: Map<string, BookSource>;
  latestPeriod: BookFinancialPeriod;
  balanceSheets: BalanceSheetSnapshot[];
}

export function buildBookSnapshotSummary({
  input, sources, latestPeriod, balanceSheets,
}: BuildBookSnapshotSummaryOptions) {
  const stock = input.pocketbase.stocks[0] ?? null;
  const estimateValues: FinancialEstimates = {};
  for (const key of ["rev_est_next_q", "rev_est_next_q2", "rev_est_current_y", "rev_est_next_y", "eps_est_next_q", "eps_est_next_q2", "eps_est_current_y", "eps_est_next_y", "shares_outstanding"] as const) {
    const value = stock?.[key];
    if (typeof value === "number" && Number.isFinite(value) && value !== 0) estimateValues[key] = value;
  }
  const stockId = "qfp:stocks";
  const earningsId = "qfp:earnings_calendar";
  for (const [id, collection] of [[stockId, "stocks"], [earningsId, "earnings_calendar"]]) sources.set(id, {
    id, kind: "pocketbase", title: `QuantFiPRO ${collection} UAMY read-only capture`, url: "https://quantfipro.com",
    publicationDate: null, reportingPeriodEnd: null,
  });
  const reviewedSummaryMatches = latestPeriod.periodEnd === "2026-06-30"
    && latestPeriod.values.rev === 7925601 && latestPeriod.values.oi === -6980900
    && latestPeriod.values.ni === 110290 && latestPeriod.operatingExpenses === 7564197
    && balanceSheets[0]?.values.cashAndEquivalents === 41434379
    && sources.has("sec:0001104659-26-094035");
  const executiveSummary: FinancialBookSnapshot["executiveSummary"] = reviewedSummaryMatches ? {
    title: "Production expansion and financial results",
    reportingPeriodEnd: "2026-06-30", publicationDate: "2026-08-11", editorialStatus: "sourced-research-summary", refreshRequired: false,
    paragraphs: [
      { text: "United States Antimony produces antimony and zeolite. Second-quarter revenue was $7.93 million, down from $10.53 million a year earlier.", sourceIds: ["sec:0001104659-26-094035"] },
      { text: "Operating loss was $6.98 million. Net income of $0.11 million included a $6.79 million unrealized gain on equity investments; diluted EPS was reported as nil.", sourceIds: ["sec:0001104659-26-094035"] },
      { text: "Thompson Falls expansion was substantially completed during the quarter. Approximately $4.1 million of assets entered service late in the period.", sourceIds: ["sec:0001104659-26-094035"] },
      { text: "Initial DLA shipments were accepted in July. Their $2.6 million of revenue belongs to the third quarter, beyond these statements.", sourceIds: ["sec:0001104659-26-094035"] },
      { text: "At June 30, cash and equivalents were $41.43 million. First-half operating cash use was $20.72 million and cash capital expenditure was $22.81 million.", sourceIds: ["sec:0001104659-26-094035"] },
    ],
  } : null;
  if (executiveSummary && input.asOf >= "2026-09-30" && executiveSummary.reportingPeriodEnd === "2026-06-30") {
    const operationalId = "usac:2026-09-30-shipments";
    sources.set(operationalId, {
      id: operationalId, kind: "company-disclosure", title: "USAC third-quarter antimony shipment update, September 30, 2026",
      url: "https://usantimony.com/wp-content/uploads/gravity_forms/2-dbc5eb4a0dee7afbc4a7138457de0fdb/2026/09/2026-09-30-DLA-Shipments-to-go-on-website.pdf",
      publicationDate: "2026-09-30", reportingPeriodEnd: null,
    });
    executiveSummary.publicationDate = "2026-09-30";
    executiveSummary.paragraphs.push({
      text: "A September 30 operational update reported Bolivian antimony feedstock arriving at Thompson Falls during the third quarter and processing of Stibnite Hill material beginning. These subsequent developments are separate from the June financial statements.",
      sourceIds: [operationalId],
    });
  }
  // Reviewed November 13, 2026 against the September 30 Form 10-Q and the
  // November 12 Form 8-K Exhibit 99.1; prints only while the figures match.
  const tenQ = "sec:0001104659-26-126202", release = "sec:0001104659-26-126237";
  const reviewedThirdQuarter = !executiveSummary && latestPeriod.periodEnd === "2026-09-30"
    && latestPeriod.values.rev === 10133437 && latestPeriod.values.oi === -5983345
    && latestPeriod.values.ni === -9526056 && latestPeriod.operatingExpenses === 10277487
    && balanceSheets[0]?.values.cashAndEquivalents === 30053201 && sources.has(tenQ) && input.asOf >= "2026-11-12";
  if (reviewedThirdQuarter) {
    sources.set(release, {
      id: release, kind: "sec-filing", title: "UAMY 8-K Exhibit 99.1, third-quarter results release, filed 2026-11-12",
      url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926126237/tm2629635d1_ex99-1.htm",
      publicationDate: "2026-11-12", reportingPeriodEnd: "2026-09-30", accession: "0001104659-26-126237",
    });
  }
  const thirdQuarterSummary: FinancialBookSnapshot["executiveSummary"] = reviewedThirdQuarter ? {
    title: "DLA acceptances and volume guidance",
    reportingPeriodEnd: "2026-09-30", publicationDate: "2026-11-12", editorialStatus: "sourced-research-summary", refreshRequired: false,
    paragraphs: [
      { text: "United States Antimony produces antimony and zeolite. Third-quarter revenue was $10.13 million, up from $8.70 million a year earlier.", sourceIds: [tenQ] },
      { text: "Operating loss was $5.98 million. Net loss of $9.53 million included a $3.85 million unrealized loss on the Larvotto Resources investment.", sourceIds: [tenQ] },
      { text: "Antimony revenue was $9.09 million and zeolite $1.04 million. The DLA accepted about 162,000 lb of metal ingots in the quarter, about $5.1 million of revenue.", sourceIds: [tenQ, release] },
      { text: "At September 30, cash and equivalents were $30.05 million, with $20.93 million more in Treasury securities. Nine-month operating cash use was $24.72 million and cash capital expenditure $28.35 million.", sourceIds: [tenQ] },
      { text: "Guidance moved from revenue to volume: 1.68 to 1.81 million lb of antimony sold in 2026, including about 276,000 to 356,000 lb accepted by the DLA. The $60 to $75 million revenue guidance was withdrawn.", sourceIds: [release] },
      { text: "In October the DLA accepted three more shipments, about 113,000 lb and $3.6 million. That revenue belongs to the fourth quarter, beyond these statements.", sourceIds: [tenQ] },
    ],
  } : null;
  if (input.asOf >= "2026-01-05") sources.set("sec:2026-01-05-shareholder-letter", {
    id: "sec:2026-01-05-shareholder-letter", kind: "company-disclosure", title: "Authentic shareholder letter furnished as January 5, 2026 Form 8-K Exhibit 99.1; candidate for a future chapter",
    url: "https://www.sec.gov/Archives/edgar/data/101538/000110465926000409/tm261769d1_ex99-1.htm",
    publicationDate: "2026-01-05", reportingPeriodEnd: null, accession: "0001104659-26-000409",
  });

  return {
    stock, estimateValues, stockId, earningsId, executiveSummary: executiveSummary ?? thirdQuarterSummary,
  };
}
