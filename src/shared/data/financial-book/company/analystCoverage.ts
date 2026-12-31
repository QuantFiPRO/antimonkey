/**
 * Analyst Coverage manifest: report metadata read from the supplied PDFs on
 * 2026-10-13. Only bibliographic facts and the rating/target lines each report
 * prints are kept here; this module is shared by both editions. The reports
 * themselves, their cover renders and file locations are private to the
 * desktop adapter (scripts/financial-book/assets/photos/private-artwork.mjs) and are never
 * redistributed: four of the five carry recipient watermarks.
 *
 * Adding or replacing a report changes this list only. The binder's pages,
 * tabs and Blender geometry do not depend on how many reports exist.
 */
export interface AnalystReport {
  id: string;
  firm: string;
  reportDate: string;
  title: string;
  reportType: string | null;
  rating: string | null;
  priceTargetUsd: number | null;
  priorPriceTargetUsd: number | null;
  /** William Blair prints a fair value, not a price target. */
  fairValueUsd: number | null;
  priceAtReportUsd: number | null;
  analysts: readonly string[];
  pages: number;
  /** Verbatim rating/target line and its page, so the printed claim can be checked. */
  evidence: { quote: string; page: number };
}

export const analystCoverage = {
  reviewedOn: "2026-10-13",
  reports: [
    {
      id: "texas-capital", firm: "Texas Capital Securities", reportDate: "2026-10-07",
      title: "Initiating Coverage with Buy Rating and $9.50 PT", reportType: "Initiating coverage",
      rating: "Buy", priceTargetUsd: 9.5, priorPriceTargetUsd: null, fairValueUsd: null, priceAtReportUsd: 3.95,
      analysts: ["Matthew Key"], pages: 24,
      evidence: { quote: "Initiating Coverage with Buy Rating and $9.50 PT", page: 1 },
    },
    {
      id: "alliance-global-partners", firm: "A.G.P. / Alliance Global Partners", reportDate: "2026-08-12",
      title: "Looking Beyond Quarterly Bumpiness; Antimony Mining Activity Ramp to Drive Margin Expansion", reportType: "Company update",
      rating: "Buy", priceTargetUsd: 13.5, priorPriceTargetUsd: null, fairValueUsd: null, priceAtReportUsd: 6.58,
      analysts: ["Jake Sekelsky"], pages: 5,
      evidence: { quote: "we are reiterating our Buy rating and $13.50 price target.", page: 1 },
    },
    {
      id: "b-riley", firm: "B. Riley Securities", reportDate: "2026-08-12",
      title: "Guidance Cut Unavoidable Given Soft Antimony Prices & Thompson Falls Delays; 2H Execution Offers Reset Opp", reportType: "Flash · company update",
      rating: "Buy", priceTargetUsd: 13, priorPriceTargetUsd: null, fairValueUsd: null, priceAtReportUsd: 6.58,
      analysts: ["Nick Giles", "Fedor Shabalin"], pages: 7,
      evidence: { quote: "Buy; $13.00 PT; $975.1M Market Cap", page: 1 },
    },
    {
      id: "hc-wainwright", firm: "H.C. Wainwright & Co.", reportDate: "2026-08-12",
      title: "2Q26 Financial Results; Revised Guidance; DLA Shipments Begin as Thompson Falls Ramp Takes Shape; Reiterate Buy; PT Down", reportType: "Target price revision",
      rating: "Buy", priceTargetUsd: 9.25, priorPriceTargetUsd: 11.75, fairValueUsd: null, priceAtReportUsd: 6.58,
      analysts: ["Heiko F. Ihle, CFA", "Case Bongirne"], pages: 5,
      evidence: { quote: "decrease our PT to $9.25 from $11.75", page: 2 },
    },
    {
      id: "william-blair", firm: "William Blair & Company", reportDate: "2026-08-12",
      title: "Second-Quarter Miss and 2026 Guidance Decreased, Though Government Shipments Increasing", reportType: null,
      rating: "Outperform", priceTargetUsd: null, priorPriceTargetUsd: null, fairValueUsd: 9, priceAtReportUsd: 6.58,
      analysts: ["Neal Dingmann", "Bert Donnes"], pages: 8,
      evidence: { quote: "We suggest an equally weighted fair value of $9 per share, or 37% upside.", page: 1 },
    },
  ] satisfies readonly AnalystReport[],
} as const;

export const ANALYST_REPORTS: readonly AnalystReport[] = analystCoverage.reports;

export function analystReport(id: string | undefined): AnalystReport {
  return ANALYST_REPORTS.find((report) => report.id === id) ?? ANALYST_REPORTS[0];
}

export const formatUsd = (value: number) => `$${value.toFixed(2)}`;

/** The target line a report prints: a price target, a fair value, or neither. */
export function analystTarget(report: AnalystReport): { label: string; value: string } {
  if (report.priceTargetUsd !== null) return { label: "Price target", value: formatUsd(report.priceTargetUsd) };
  if (report.fairValueUsd !== null) return { label: "Fair value", value: formatUsd(report.fairValueUsd) };
  return { label: "Price target", value: "—" };
}
